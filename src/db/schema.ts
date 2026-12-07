import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/**
 * Base local del celular (§11.1), cifrada con SQLCipher. Guarda lo necesario para vender sin
 * internet: catálogo sin costos, usuarios del celular con el hash de su PIN, la sesión de caja,
 * los parámetros y la cola de operaciones por enviar. Importes y cantidades van como texto.
 */

export const units = sqliteTable('units', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  abbreviation: text('abbreviation').notNull(),
  allowsFraction: integer('allows_fraction', { mode: 'boolean' }).notNull(),
  decimalPrecision: integer('decimal_precision').notNull(),
})

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull(),
})

export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey(),
    internalCode: text('internal_code').notNull(),
    name: text('name').notNull(),
    /** Nombre y código en minúsculas y sin acentos, para buscar rápido sin conexión. */
    searchText: text('search_text').notNull(),
    categoryId: text('category_id'),
    baseUnitCode: text('base_unit_code').notNull(),
    controlsInventory: integer('controls_inventory', { mode: 'boolean' }).notNull(),
    imageUrl: text('image_url'),
    active: integer('active', { mode: 'boolean' }).notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('products_internal_code').on(t.internalCode), index('products_search').on(t.searchText)],
)

export const presentations = sqliteTable(
  'presentations',
  {
    id: text('id').primaryKey(),
    productId: text('product_id').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    factorToBase: text('factor_to_base').notNull(),
    isBase: integer('is_base', { mode: 'boolean' }).notNull(),
    saleEnabled: integer('sale_enabled', { mode: 'boolean' }).notNull(),
    salePrice: text('sale_price').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull(),
  },
  (t) => [index('presentations_product').on(t.productId)],
)

export const barcodes = sqliteTable('barcodes', {
  code: text('code').primaryKey(),
  presentationId: text('presentation_id').notNull(),
})

/** Usuarios vinculados a este celular, para entrar y autorizar con PIN sin internet (§11.8). */
export const offlineUsers = sqliteTable('offline_users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  fullName: text('full_name').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull(),
  pinHash: text('pin_hash'),
  roles: text('roles', { mode: 'json' }).$type<string[]>().notNull(),
  permissions: text('permissions', { mode: 'json' }).$type<string[]>().notNull(),
  maxDiscountPercent: text('max_discount_percent'),
})

/** Valores sueltos: cursor de sincronización, sesión de caja abierta, parámetros sin conexión. */
export const kv = sqliteTable('kv', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
})

/**
 * Cola de operaciones (outbox, §11.4). Cada venta o devolución se guarda aquí en la misma
 * transacción que la crea y se envía en orden de `deviceSequence`; un reintento manda el mismo
 * UUID y el servidor no la duplica.
 */
export const outbox = sqliteTable(
  'outbox',
  {
    id: text('id').primaryKey(),
    deviceSequence: integer('device_sequence').notNull().unique(),
    userId: text('user_id').notNull(),
    entityType: text('entity_type', { enum: ['SALE', 'RETURN'] }).notNull(),
    entityId: text('entity_id').notNull(),
    operationType: text('operation_type').notNull(),
    schemaVersion: integer('schema_version').notNull(),
    payload: text('payload', { mode: 'json' }).notNull(),
    createdAt: text('created_at').notNull(),
    status: text('status', { enum: ['PENDING', 'APPLIED', 'REJECTED', 'CONFLICT'] }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    errorCode: text('error_code'),
    response: text('response', { mode: 'json' }),
    syncedAt: text('synced_at'),
  },
  (t) => [index('outbox_status').on(t.status, t.deviceSequence)],
)

export type ServerPayment = { id: string; method: string; amount: string; tenderedAmount: string | null; changeAmount: string | null; status: string }

/**
 * Ventas hechas en este celular, para el historial, la reimpresión y saber si ya llegaron al
 * servidor (el estado sale de la operación en `outbox`). `payload` es exactamente lo que se envió.
 */
export const sales = sqliteTable(
  'sales',
  {
    id: text('id').primaryKey(),
    folio: text('folio').notNull().unique(),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    cashSessionId: text('cash_session_id').notNull(),
    createdAt: text('created_at').notNull(),
    total: text('total').notNull(),
    cashChange: text('cash_change'),
    hasTransfer: integer('has_transfer', { mode: 'boolean' }).notNull(),
    itemCount: integer('item_count').notNull(),
    offlineElapsedMinutes: integer('offline_elapsed_minutes').notNull(),
    payload: text('payload', { mode: 'json' }).notNull(),
    /** Nombre del producto y de la presentación de cada partida, como se vendió: para el ticket. */
    itemNames: text('item_names', { mode: 'json' }).$type<{ product: string; presentation: string }[]>(),
    printedAt: text('printed_at'),
    /** Estado de la transferencia según el servidor: PENDING hasta que el supervisor la confirme o rechace (§8). */
    transferStatus: text('transfer_status', { enum: ['PENDING', 'CONFIRMED', 'REJECTED'] }),
    /** Saldo por cobrar según el servidor (tras rechazar una transferencia). */
    balanceDue: text('balance_due'),
    /** Pagos como los tiene el servidor (con su estado), para el ticket después de confirmar o cobrar el saldo. */
    serverPayments: text('server_payments', { mode: 'json' }).$type<ServerPayment[]>(),
  },
  (t) => [index('sales_created').on(t.createdAt)],
)

export type ReturnLine = { saleItemId: string; productName: string; presentationName: string; quantity: string; amount: string; restock: boolean }

/**
 * Devoluciones hechas en este celular (§9). Sirven para descontar lo ya devuelto de las ventas
 * locales cuando no hay conexión y para mostrar el estado del vale. El token del QR nunca se
 * guarda aquí (§10.4): solo vive en memoria hasta imprimir el ticket.
 */
export const returns = sqliteTable(
  'returns',
  {
    id: text('id').primaryKey(),
    folio: text('folio').notNull().unique(),
    saleId: text('sale_id').notNull(),
    saleFolio: text('sale_folio').notNull(),
    userName: text('user_name').notNull(),
    createdAt: text('created_at').notNull(),
    reason: text('reason').notNull(),
    lines: text('lines', { mode: 'json' }).$type<ReturnLine[]>().notNull(),
    totalAmount: text('total_amount').notNull(),
    cashAmount: text('cash_amount').notNull(),
    creditAmount: text('credit_amount').notNull(),
    voucherId: text('voucher_id'),
    voucherFolio: text('voucher_folio'),
    voucherExpiresAt: text('voucher_expires_at'),
    offline: integer('offline', { mode: 'boolean' }).notNull(),
    /** Del servidor: COMPLETED, IN_REVIEW o CANCELLED; null mientras no llega. */
    status: text('status'),
    voucherStatus: text('voucher_status'),
    printedAt: text('printed_at'),
  },
  (t) => [index('returns_sale').on(t.saleId), index('returns_created').on(t.createdAt)],
)
