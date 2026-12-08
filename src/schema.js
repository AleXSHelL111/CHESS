import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const rooms = sqliteTable('rooms', {
  id: text('id').primaryKey(),
  host: text('host').notNull(),
  guest: text('guest'),
  match: text('match').notNull(),
  version: integer('version').notNull(),
  updated: integer('updated').notNull(),
}, (table) => [index('rooms_updated').on(table.updated)]);
