import type { Kysely } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // The rooms an invite names give their whole history unless this says from joining
  await db.schema
    .alterTable('app.invite')
    .addColumn('rooms_from_joining', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()

  // The labels for people someone gets when they accept
  await db.schema
    .createTable('app.invite_label')
    .addColumn('invite_id', 'uuid', (column) => column.notNull().references('app.invite.id'))
    .addColumn('label_id', 'uuid', (column) => column.notNull().references('sync.label.id'))
    .addPrimaryKeyConstraint('invite_label_pkey', ['invite_id', 'label_id'])
    .execute()

  await db.schema.createIndex('invite_label_label_id').on('app.invite_label').column('label_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.invite_label').execute()
  await db.schema.alterTable('app.invite').dropColumn('rooms_from_joining').execute()
}
