import { type Kysely, sql } from 'kysely'

// Rows that can sit in a task's private thread carry whose thread it is and who sent the task, so the thread streams
// can send them to the person, the sender and the room's admins, and room content can leave them out
const ROWS_IN_A_THREAD = ['sync.message', 'sync.attachment', 'sync.message_reaction']

// Rows that let a projected stream find what a person reads, one per person and key
const createAccessTable = async (db: Kysely<unknown>, table: string, columns: [string, string]) => {
  const name = table.replace('sync.', '')

  await db.schema
    .createTable(table)
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn(columns[0], 'uuid', (column) => column.notNull())
    .addColumn(columns[1], 'uuid', (column) => column.notNull())
    .addUniqueConstraint(`${name}_unique`, ['user_id', ...columns])
    .execute()
}

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.todo_review_verdict AS ENUM ('approved', 'returned')`.execute(db)

  // A task belongs to a message, written by the device in the same local transaction as the message
  await db.schema
    .createTable('sync.todo')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('sender_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    // Empty to ask everyone in the room
    .addColumn('chosen_user_ids', 'jsonb')
    .addColumn('due_at', 'timestamptz')
    .addColumn('closed_at', 'timestamptz')
    .addColumn('closed_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await sql`CREATE INDEX todo_open_room_id ON sync.todo (room_id) WHERE closed_at IS NULL`.execute(db)

  await db.schema
    .createTable('sync.todo_recipient')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('todo_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addUniqueConstraint('todo_recipient_todo_user_unique', ['todo_id', 'user_id'])
    .execute()

  await db.schema.createIndex('todo_recipient_room_id').on('sync.todo_recipient').column('room_id').execute()

  for (const table of ['sync.todo_response', 'sync.todo_review']) {
    const name = table.replace('sync.', '')

    await db.schema
      .createTable(table)
      .addColumn('id', 'uuid', (column) => column.primaryKey())
      .addColumn('todo_id', 'uuid', (column) => column.notNull())
      .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
      .addColumn('workspace_id', 'uuid', (column) => column.notNull())
      .addColumn('week', 'date', (column) => column.notNull())
      .addColumn('thread_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
      .addColumn('todo_sender_id', 'uuid', (column) => column.notNull().references('app.user.id'))
      .$call((builder) =>
        table === 'sync.todo_response'
          ? builder
              .addColumn('responded_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
              .addColumn('submitted_at', 'timestamptz', (column) => column.notNull())
          : builder
              .addColumn('reviewed_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
              .addColumn('verdict', sql`app.todo_review_verdict`, (column) => column.notNull())
              .addColumn('reviewed_at', 'timestamptz', (column) => column.notNull()),
      )
      .addUniqueConstraint(`${name}_todo_thread_user_unique`, ['todo_id', 'thread_user_id'])
      .execute()
  }

  for (const table of ROWS_IN_A_THREAD) {
    await db.schema.alterTable(table).addColumn('thread_user_id', 'uuid').addColumn('todo_sender_id', 'uuid').execute()
  }

  // One per person per workspace for their own task threads, and one per linked account for its main account
  await createAccessTable(db, 'sync.thread_reader', ['thread_user_id', 'workspace_id'])
  await db.schema
    .createIndex('thread_reader_thread_user_workspace')
    .on('sync.thread_reader')
    .columns(['thread_user_id', 'workspace_id'])
    .execute()

  // One per person per room they have sent a task in, while they are a member and do not run the workspace
  await createAccessTable(db, 'sync.task_sender_room', ['room_id', 'workspace_id'])
  await db.schema.createIndex('task_sender_room_room_id').on('sync.task_sender_room').column('room_id').execute()

  // One per room admin per room, for room admins who do not run the workspace
  await createAccessTable(db, 'sync.admin_room', ['room_id', 'workspace_id'])
  await db.schema.createIndex('admin_room_room_id').on('sync.admin_room').column('room_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.admin_room').execute()
  await db.schema.dropTable('sync.task_sender_room').execute()
  await db.schema.dropTable('sync.thread_reader').execute()

  for (const table of ROWS_IN_A_THREAD) {
    await db.schema.alterTable(table).dropColumn('thread_user_id').dropColumn('todo_sender_id').execute()
  }

  await db.schema.dropTable('sync.todo_review').execute()
  await db.schema.dropTable('sync.todo_response').execute()
  await db.schema.dropTable('sync.todo_recipient').execute()
  await db.schema.dropTable('sync.todo').execute()
  await sql`DROP TYPE app.todo_review_verdict`.execute(db)
}
