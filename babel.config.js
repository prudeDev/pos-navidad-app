module.exports = function (api) {
  api.cache(true)
  return {
    presets: [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
    // Las migraciones de Drizzle son archivos .sql que se incrustan en el bundle.
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  }
}
