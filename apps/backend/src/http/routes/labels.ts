import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import { Hono } from 'hono'
import { z } from 'zod'

import createLabel from '../../domains/labels/createLabel.ts'
import createLabelGroup from '../../domains/labels/createLabelGroup.ts'
import deleteLabel from '../../domains/labels/deleteLabel.ts'
import deleteLabelGroup from '../../domains/labels/deleteLabelGroup.ts'
import readLabel from '../../domains/labels/readLabel.ts'
import updateLabel from '../../domains/labels/updateLabel.ts'
import updateLabelGroup from '../../domains/labels/updateLabelGroup.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { IdSchema, NameSchema } from '../validators.ts'

const PositionSchema = z.number().int().min(0).max(10_000)
const ColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i)

const CreateLabelGroupSchema = z.object({
  organisationId: IdSchema,
  workspaceId: IdSchema.nullable().optional(),
  appliesTo: z.enum(LabelAppliesTo),
  name: NameSchema,
  selection: z.enum(LabelSelection).default(LabelSelection.many),
  position: PositionSchema.optional(),
})

const UpdateLabelGroupSchema = z.object({
  name: NameSchema.optional(),
  selection: z.enum(LabelSelection).optional(),
  position: PositionSchema.optional(),
  archived: z.boolean().optional(),
})

const CreateLabelSchema = z.object({
  organisationId: IdSchema,
  workspaceId: IdSchema.nullable().optional(),
  groupId: IdSchema.nullable().optional(),
  appliesTo: z.enum(LabelAppliesTo),
  name: NameSchema,
  color: ColorSchema.nullable().optional(),
  audience: z.enum(LabelAudience).default(LabelAudience.everyone),
  shownBesideName: z.boolean().optional(),
  position: PositionSchema.optional(),
})

const UpdateLabelSchema = z.object({
  groupId: IdSchema.nullable().optional(),
  name: NameSchema.optional(),
  color: ColorSchema.nullable().optional(),
  audience: z.enum(LabelAudience).optional(),
  shownBesideName: z.boolean().optional(),
  position: PositionSchema.optional(),
  archived: z.boolean().optional(),
})

// Making and changing labels and their groups. Putting them on rooms and people is under /rooms and /workspaces.
const labels = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .post('/groups', async (c) => {
    const input = await parseJson(c, CreateLabelGroupSchema)

    const group = await c.var.db.transaction().execute((trx) => createLabelGroup(trx, c.var.actor, input))

    return c.json({ group }, 201)
  })
  .patch('/groups/:groupId', async (c) => {
    const groupId = parseIdParam(c, 'groupId', 'label_group')
    const changes = await parseJson(c, UpdateLabelGroupSchema)

    const group = await c.var.db
      .transaction()
      .execute((trx) => updateLabelGroup(trx, c.var.actor, { groupId, ...changes }))

    return c.json({ group })
  })
  .delete('/groups/:groupId', async (c) => {
    const groupId = parseIdParam(c, 'groupId', 'label_group')

    await c.var.db.transaction().execute((trx) => deleteLabelGroup(trx, c.var.actor, { groupId }))

    return c.body(null, 204)
  })
  .post('/', async (c) => {
    const input = await parseJson(c, CreateLabelSchema)

    const label = await c.var.db.transaction().execute((trx) => createLabel(trx, c.var.actor, input))

    return c.json({ label }, 201)
  })
  .get('/:labelId', async (c) => {
    const labelId = parseIdParam(c, 'labelId', 'label')

    return c.json({ label: await readLabel(c.var.db, c.var.actor, { labelId }) })
  })
  .patch('/:labelId', async (c) => {
    const labelId = parseIdParam(c, 'labelId', 'label')
    const changes = await parseJson(c, UpdateLabelSchema)

    const label = await c.var.db.transaction().execute((trx) => updateLabel(trx, c.var.actor, { labelId, ...changes }))

    return c.json({ label })
  })
  .delete('/:labelId', async (c) => {
    const labelId = parseIdParam(c, 'labelId', 'label')

    await c.var.db.transaction().execute((trx) => deleteLabel(trx, c.var.actor, { labelId }))

    return c.body(null, 204)
  })

export default labels
