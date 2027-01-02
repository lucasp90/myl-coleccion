// El acceso a datos vive en ../shared, compartido con la web: Metro tiene que mirar esa carpeta también.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../shared')];
// ../shared no tiene node_modules: lo que Babel le agrega (helpers) se resuelve desde la app.
config.resolver.nodeModulesPaths = [...(config.resolver.nodeModulesPaths ?? []), path.resolve(__dirname, 'node_modules')];

module.exports = config;
