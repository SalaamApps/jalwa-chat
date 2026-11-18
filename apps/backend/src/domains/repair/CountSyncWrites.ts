import {
  type KyselyPlugin,
  type OperationNode,
  type PluginTransformQueryArgs,
  type PluginTransformResultArgs,
  type QueryResult,
  type RootOperationNode,
  type UnknownRow,
  TableNode,
} from 'kysely'

// The schema of a write's target table, from an insert, update or delete
const findWriteSchema = (node: RootOperationNode): string | undefined => {
  const table = (target: OperationNode | undefined) =>
    target && TableNode.is(target) ? target.table.schema?.name : undefined
  if (node.kind === 'InsertQueryNode') return table(node.into)
  if (node.kind === 'UpdateQueryNode') return table(node.table)
  if (node.kind === 'DeleteQueryNode') return table(node.from.froms[0])
  return undefined
}

/**
 * Counts the rows that writes to the synced tables changed, for a repair to report drift. An upsert that found the row
 * already right changes none, so it counts none.
 */
class CountSyncWrites implements KyselyPlugin {
  count = 0
  readonly #writes = new WeakSet<object>()

  transformQuery({ node, queryId }: PluginTransformQueryArgs): RootOperationNode {
    if (findWriteSchema(node) === 'sync') this.#writes.add(queryId)
    return node
  }

  transformResult({ result, queryId }: PluginTransformResultArgs): Promise<QueryResult<UnknownRow>> {
    if (this.#writes.has(queryId)) this.count += Number(result.numAffectedRows ?? 0n)
    return Promise.resolve(result)
  }
}

export default CountSyncWrites
