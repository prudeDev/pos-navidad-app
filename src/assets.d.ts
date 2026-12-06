// Archivos que Metro incrusta en el bundle.
declare module '*.css'
declare module '*.sql' {
  const sql: string
  export default sql
}
