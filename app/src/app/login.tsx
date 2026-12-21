import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { supabase, supabaseConfigured } from '../lib/supabase';
import { colors } from '../lib/theme';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function signIn() {
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) Alert.alert('No se pudo ingresar', error.message);
    else router.replace('/');
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>MyL Colección</Text>
      {!supabaseConfigured && (
        <Text style={styles.warn}>Falta configurar Supabase (EXPO_PUBLIC_SUPABASE_URL / ANON_KEY).</Text>
      )}
      <TextInput
        style={styles.input}
        placeholder="Email"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <View style={styles.passwordRow}>
        <TextInput
          style={[styles.input, styles.passwordInput]}
          placeholder="Contraseña"
          placeholderTextColor={colors.muted}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={signIn}
        />
        <Pressable
          style={styles.eye}
          onPress={() => setShowPassword((v) => !v)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
          <Ionicons name={showPassword ? 'eye-off' : 'eye'} size={22} color={colors.muted} />
        </Pressable>
      </View>
      <Pressable style={styles.button} onPress={signIn} disabled={busy}>
        {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={styles.buttonTxt}>Ingresar</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', gap: 12, backgroundColor: colors.bg },
  title: { color: colors.accent, fontSize: 28, fontWeight: '800', textAlign: 'center', marginBottom: 16 },
  warn: { color: colors.danger, textAlign: 'center' },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    fontSize: 16,
  },
  passwordRow: { justifyContent: 'center' },
  passwordInput: { paddingRight: 48 },
  eye: { position: 'absolute', right: 12, padding: 4 },
  button: { backgroundColor: colors.accent, padding: 16, borderRadius: 10, alignItems: 'center' },
  buttonTxt: { color: colors.bg, fontSize: 16, fontWeight: '700' },
});
