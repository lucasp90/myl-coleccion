import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getMatcher, getPrinting, type Entry } from '../lib/catalog';
import { normalize, type Printing } from '../lib/matcher';
import {
  completeTrade,
  createTrade,
  deleteTrade,
  releaseReservation,
  reserve,
  setTradeGet,
  updateTrade,
  type Reservation,
  type Trade,
} from '../lib/supabase';
import { colors } from '../lib/theme';
import { formatPrice, parsePrice } from './CardDetail';
import { CardPicker, type PickerOption } from './CardPicker';
import { CardRow, Stepper } from './CardRow';
import { personKey } from './NewReservation';

type Line = { id: number; printing: Printing; quantity: number };

type Props = {
  /** null: cambio nuevo (se crea al poner la persona). */
  trade: Trade | null;
  /** Cartas que doy mientras el cambio está pendiente. */
  gives: Reservation[];
  /** Colección con las reservas al día; null hasta que se pide con `loadEntries`. */
  entries: Entry[] | null;
  loadEntries: () => Promise<void>;
  people: string[];
  /** Vuelve a leer todo y deja abierto el cambio `id`. */
  reload: (id: number) => Promise<void>;
  onClose: () => void;
};

function toLines(rows: { id: number; printing_id: number; quantity: number }[]): Line[] {
  return rows.flatMap((r) => {
    const printing = getPrinting(r.printing_id);
    return printing ? [{ id: r.id, printing, quantity: r.quantity }] : [];
  });
}

const amountText = (money: number) => (money ? String(Math.abs(money)).replace('.', ',') : '');

export function tradeSummary(person: string, give: Line[], get: Line[], money: number) {
  const list = (lines: Line[]) =>
    lines.map((l) => `• ${l.printing.name} (${l.printing.editionTitle} #${l.printing.number}) x${l.quantity}`);
  return [
    `Cambio con ${person}:`,
    ...(give.length ? ['', 'Te doy:', ...list(give)] : []),
    ...(get.length ? ['', 'Me das:', ...list(get)] : []),
    ...(money > 0 ? ['', `Me pagás: ${formatPrice(money)}`] : money < 0 ? ['', `Te pago: ${formatPrice(-money)}`] : []),
  ].join('\n');
}

export function TradeEditor({ trade, gives, entries, loadEntries, people, reload, onClose }: Props) {
  const [person, setPerson] = useState(trade?.person ?? '');
  const [amount, setAmount] = useState(amountText(trade?.money ?? 0));
  const [sign, setSign] = useState<1 | -1>((trade?.money ?? 0) < 0 ? -1 : 1);
  const [picking, setPicking] = useState<'give' | 'get' | null>(null);
  const insets = useSafeAreaInsets();
  const [saving, setSaving] = useState(0);
  /** Lo recibido según lo último guardado, para sumar varias veces la misma carta sin esperar a recargar. */
  const gotten = useRef(new Map<number, { id: number; quantity: number }>());
  const done = Boolean(trade?.done_at);

  const giveLines = toLines(done ? (trade?.trade_items ?? []).filter((i) => i.direction === 'give') : gives);
  const getItems = (trade?.trade_items ?? []).filter((i) => i.direction === 'get');
  const getLines = toLines(getItems);

  const key = personKey(person);
  const suggestions = done
    ? []
    : people.filter((p) => personKey(p) !== key && (!key || personKey(p).includes(key))).slice(0, 6);

  async function busy<T>(action: () => Promise<T>) {
    setSaving((n) => n + 1);
    try {
      return await action();
    } finally {
      setSaving((n) => n - 1);
    }
  }

  async function run(action: () => Promise<unknown>) {
    return busy(async () => {
      let ok = true;
      try {
        await action();
      } catch (e) {
        ok = false;
        Alert.alert('No se pudo actualizar', (e as Error).message);
      }
      if (trade) await reload(trade.id);
      return ok;
    });
  }

  function openPicker(which: 'give' | 'get') {
    // getItems tiene que estar al día: si se está guardando algo, esperar.
    if (saving) return;
    gotten.current = new Map(getItems.map((i) => [i.printing_id, { id: i.id, quantity: i.quantity }]));
    if (which === 'give' && !entries) loadEntries();
    setPicking(which);
  }

  async function savePerson(name = person) {
    const k = personKey(name);
    // Misma persona escrita igual o con otra grafía: no renombrar el cambio.
    if (trade && k && k === personKey(trade.person)) return true;
    const who = (k && people.find((p) => personKey(p) === k)) || name.trim();
    if (!who) return true;
    setPerson(who);
    if (!trade) {
      try {
        await reload(await createTrade(who));
      } catch (e) {
        Alert.alert('No se pudo crear el cambio', (e as Error).message);
        return false;
      }
    } else if (who !== trade.person) return run(() => updateTrade(trade.id, { person: who }));
    return true;
  }

  /** Guarda el monto en pantalla; devuelve el monto guardado, o null si es inválido. */
  async function saveMoney(nextSign = sign): Promise<number | null> {
    if (!trade) return null;
    const parsed = amount.trim() ? parsePrice(amount) : 0;
    if (parsed === null) {
      Alert.alert('Monto inválido', 'Usá un formato como 2.000 o 2.000,50.');
      return null;
    }
    const money = nextSign * parsed;
    // Si cambia el monto o quién paga, el pago anterior ya no vale.
    if (money !== trade.money && !(await run(() => updateTrade(trade.id, { money, paid: false })))) return null;
    return money;
  }

  /** Lo que está en pantalla puede no estar guardado si el campo sigue con foco. */
  async function commitEdits() {
    if (!(await savePerson())) return null;
    return saveMoney();
  }

  async function close() {
    if (trade && (await commitEdits()) === null) return;
    onClose();
  }

  async function togglePaid() {
    if (!trade) return;
    const money = await commitEdits();
    if (money === null) return;
    // Se invierte lo que se veía al tocar, aunque commitEdits haya desmarcado Pagado.
    run(() => updateTrade(trade.id, { paid: !trade.paid }));
  }

  async function share() {
    if (!trade) return;
    const money = await commitEdits();
    if (money === null) return;
    Share.share({ message: tradeSummary(person.trim() || trade.person, giveLines, getLines, money) });
  }

  const searchGive = useCallback(
    (q: string): PickerOption[] => {
      const n = normalize(q);
      return (entries ?? [])
        .filter((r) => r.quantity - r.reserved > 0 && (!n || normalize(`${r.printing.name} ${r.printing.editionTitle}`).includes(n)))
        .map((r) => ({ printing: r.printing, max: r.quantity - r.reserved, subtitle: `Sin reservar: ${r.quantity - r.reserved}` }));
    },
    [entries],
  );

  const searchGet = useCallback(
    (q: string): PickerOption[] => (q.trim().length >= 2 ? getMatcher().search(q, 100).map((p) => ({ printing: p })) : []),
    [],
  );

  async function complete() {
    if (!trade) return;
    const money = await commitEdits();
    if (money === null) return;
    Alert.alert(
      '¿Concretar el cambio?',
      [
        giveLines.length ? `Se descuentan de tu colección ${giveLines.reduce((n, l) => n + l.quantity, 0)} cartas.` : '',
        getLines.length ? `Se suman ${getLines.reduce((n, l) => n + l.quantity, 0)} cartas (y se quitan de deseados).` : '',
        money && (money !== trade.money || !trade.paid) ? 'El pago queda pendiente hasta que lo marques.' : '',
      ]
        .filter(Boolean)
        .join('\n'),
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Concretar', onPress: () => run(() => completeTrade(trade.id)) },
      ],
    );
  }

  function remove() {
    if (!trade) return onClose();
    Alert.alert(
      done ? '¿Borrar del historial?' : '¿Cancelar el cambio?',
      done ? 'Tu colección no cambia.' : 'Se liberan las cartas que ibas a dar.',
      [
        { text: 'Volver', style: 'cancel' },
        {
          text: done ? 'Borrar' : 'Cancelar cambio',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteTrade(trade.id);
              onClose();
            } catch (e) {
              Alert.alert('No se pudo borrar', (e as Error).message);
            }
          },
        },
      ],
    );
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={close}>
      <KeyboardAvoidingView style={styles.backdrop} behavior="padding">
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View style={[styles.sheet, { marginTop: insets.top + 24, paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.top}>
            <Text style={styles.title}>{trade ? (done ? 'Cambio concretado' : 'Cambio pendiente') : 'Nuevo cambio'}</Text>
            {saving ? (
              <View style={styles.saving}>
                <ActivityIndicator size="small" color={colors.accent} />
                <Text style={styles.meta}>Guardando…</Text>
              </View>
            ) : null}
            <Pressable onPress={close} hitSlop={8}>
              <Text style={styles.link}>Cerrar</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.body} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
            <TextInput
              style={styles.input}
              placeholder="Con quién"
              placeholderTextColor={colors.muted}
              value={person}
              onChangeText={setPerson}
              onEndEditing={() => trade && savePerson()}
              editable={!done}
            />
            {suggestions.length ? (
              <View style={styles.chips}>
                {suggestions.map((p) => (
                  <Pressable key={p} onPress={() => (trade ? savePerson(p) : setPerson(p))} style={styles.chip}>
                    <Text style={styles.chipText}>{p}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {!trade ? (
              <Pressable style={[styles.button, styles.primary]} onPress={() => savePerson()}>
                <Text style={styles.primaryTxt}>Crear cambio</Text>
              </Pressable>
            ) : (
              <>
                <View style={styles.section}>
                  <Text style={styles.heading}>Doy</Text>
                  {!done ? (
                    <Pressable onPress={() => openPicker('give')} hitSlop={8}>
                      <Text style={styles.link}>+ Agregar</Text>
                    </Pressable>
                  ) : null}
                </View>
                {giveLines.length ? null : <Text style={styles.meta}>Ninguna carta.</Text>}
                {giveLines.map((l) => (
                  <CardRow
                    key={l.id}
                    printing={l.printing}
                    subtitle={`x${l.quantity}`}
                    right={
                      done ? undefined : (
                        <Pressable onPress={() => run(() => releaseReservation(l.id))} hitSlop={8}>
                          <Text style={styles.danger}>Quitar</Text>
                        </Pressable>
                      )
                    }
                  />
                ))}

                <View style={styles.section}>
                  <Text style={styles.heading}>Recibo</Text>
                  {!done ? (
                    <Pressable onPress={() => openPicker('get')} hitSlop={8}>
                      <Text style={styles.link}>+ Agregar</Text>
                    </Pressable>
                  ) : null}
                </View>
                {getLines.length ? null : <Text style={styles.meta}>Ninguna carta.</Text>}
                {getLines.map((l) => (
                  <CardRow
                    key={l.id}
                    printing={l.printing}
                    subtitle={done ? `x${l.quantity}` : undefined}
                    right={
                      done ? undefined : (
                        <Stepper
                          value={l.quantity}
                          onChange={(q) => run(() => setTradeGet(trade.id, getItems.find((i) => i.id === l.id), l.printing.id, Math.max(0, q)))}
                        />
                      )
                    }
                  />
                ))}

                <Text style={styles.heading}>Dinero</Text>
                <View style={styles.chips}>
                  {([1, -1] as const).map((s) => (
                    <Pressable
                      key={s}
                      onPress={() => {
                        setSign(s);
                        saveMoney(s);
                      }}
                      style={[styles.chip, sign === s && styles.chipActive]}>
                      <Text style={[styles.chipText, sign === s && styles.chipTextActive]}>{s > 0 ? 'Me pagan' : 'Pago yo'}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Monto (ARS), opcional"
                  placeholderTextColor={colors.muted}
                  keyboardType="decimal-pad"
                  value={amount}
                  onChangeText={setAmount}
                  onEndEditing={() => saveMoney()}
                />
                {trade.money ? (
                  <Pressable
                    onPress={togglePaid}
                    style={[styles.chip, styles.paid, trade.paid && styles.chipActive]}>
                    <Text style={[styles.chipText, trade.paid && styles.chipTextActive]}>
                      {trade.paid ? '✓ Pagado' : 'Marcar como pagado'}
                    </Text>
                  </Pressable>
                ) : null}

                <View style={styles.actions}>
                  {!done ? (
                    <Pressable style={[styles.button, styles.primary]} onPress={complete}>
                      <Text style={styles.primaryTxt}>Concretar</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={styles.button}
                    onPress={share}>
                    <Text style={styles.link}>Enviar resumen</Text>
                  </Pressable>
                  <Pressable style={styles.button} onPress={remove}>
                    <Text style={styles.danger}>{done ? 'Borrar del historial' : 'Cancelar cambio'}</Text>
                  </Pressable>
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      {trade && picking === 'give' ? (
        <CardPicker
          title="Cartas que doy"
          placeholder="Buscar en tu colección…"
          search={searchGive}
          loading={!entries}
          onPick={(p, n) =>
            busy(async () => {
              await reserve(p.id, trade.person, n, trade.id);
              await reload(trade.id);
            })
          }
          onClose={() => setPicking(null)}
        />
      ) : null}
      {trade && picking === 'get' ? (
        <CardPicker
          title="Cartas que recibo"
          placeholder="Nombre, producto o número…"
          search={searchGet}
          onPick={(p, n) =>
            busy(async () => {
              const item = gotten.current.get(p.id);
              const saved = await setTradeGet(trade.id, item, p.id, (item?.quantity ?? 0) + n);
              if (saved) gotten.current.set(p.id, saved);
              await reload(trade.id);
            })
          }
          onClose={() => setPicking(null)}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
  sheet: { flexShrink: 1, backgroundColor: colors.bg, padding: 12, gap: 10, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  body: { flexGrow: 0 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  saving: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 16,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.accent, paddingVertical: 6, paddingHorizontal: 12 },
  chipActive: { backgroundColor: colors.accent },
  chipText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: colors.bg },
  paid: { alignSelf: 'flex-start' },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: 6 },
  meta: { color: colors.muted },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  danger: { color: colors.danger, fontSize: 15, fontWeight: '600' },
  actions: { gap: 4, marginTop: 12 },
  button: { alignItems: 'center', paddingVertical: 12, borderRadius: 10 },
  primary: { backgroundColor: colors.accent },
  primaryTxt: { color: colors.bg, fontSize: 16, fontWeight: '700' },
});
