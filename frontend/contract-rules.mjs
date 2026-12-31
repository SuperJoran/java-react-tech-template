const isObject = (value) => typeof value === 'object' && value !== null
const pascalCase = (operationId) => operationId.charAt(0).toUpperCase() + operationId.slice(1)
const isError = (status) => status === 'default' || /^[45]/.test(status)
const isJson = (mediaType) => /[/+]json\b/.test(mediaType)
const componentName = (schema) => /^#\/components\/schemas\/([^/]+)$/.exec(schema.$ref ?? '')?.[1]

const describesObject = (schema) =>
  schema.type === 'object' ||
  ['properties', 'additionalProperties', 'allOf', 'oneOf', 'anyOf'].some((key) => schema[key])

function follow(ctx, { node, location }) {
  if (!node?.$ref) {
    return { node, location }
  }
  return ctx.resolve(node, location.source.absoluteRef)
}

function child({ node, location }, ...path) {
  return { node: path.reduce((value, key) => value?.[key], node), location: location.child(path) }
}

function childrenOf(parent, ...path) {
  const container = child(parent, ...path)
  return isObject(container.node) ? Object.keys(container.node).map((key) => ({ key, ...child(container, key) })) : []
}

function nestedSchemas(schema) {
  return [
    ...childrenOf(schema, 'properties'),
    ...['allOf', 'oneOf', 'anyOf'].flatMap((key) => childrenOf(schema, key)),
    child(schema, 'additionalProperties'),
    { ...child(schema, 'items'), isListEntry: true },
  ].filter(({ node }) => isObject(node))
}

function operationTag() {
  return {
    Operation(operation, ctx) {
      const { operationId, tags = [] } = operation
      if (!operationId) {
        return
      }
      if (!/^[a-z][a-zA-Z0-9]*$/.test(operationId)) {
        ctx.report({
          message: `Write the operationId "${operationId}" in camelCase, for example placeOrder.`,
          location: ctx.location.child('operationId'),
        })
      }
      const tag = pascalCase(operationId)
      if (tags.length !== 1 || tags[0] !== tag) {
        ctx.report({
          message: `Give ${operationId} its own tag: \`tags: [${tag}]\`. The backend generates one interface per tag.`,
          location: tags.length > 0 ? ctx.location.child('tags') : ctx.location.key(),
        })
      }
    },
  }
}

function ownSchemas() {
  const owners = new Map()

  return {
    Operation(operation, ctx) {
      if (!operation.operationId) {
        return
      }
      const owner = pascalCase(operation.operationId)
      const visited = new Set()

      function checkNested(schema) {
        for (const nested of nestedSchemas(schema)) {
          const suffix = nested.isListEntry ? 'Item' : ''
          checkSchema(nested, {
            valid: (name) => name.startsWith(owner) && name.endsWith(suffix),
            wanted: nested.isListEntry ? `${owner}Item` : `a schema with a name that starts with ${owner}`,
          })
        }
      }

      function namingMistake(name, { valid, wanted }) {
        if (!name || !valid(name)) {
          return `Use ${wanted} from components/schemas here, instead of ${name ?? 'an inline schema'}.`
        }
        const otherOwner = owners.get(name) ?? owner
        return otherOwner === owner
          ? undefined
          : `${name} already belongs to ${otherOwner}. Give ${owner} its own schema.`
      }

      function checkSchema(schema, expected) {
        const target = follow(ctx, schema)
        if (!isObject(target.node)) {
          return
        }
        const name = componentName(schema.node)
        if (expected.always || describesObject(target.node)) {
          const message = namingMistake(name, expected)
          if (message) {
            ctx.report({ message, location: schema.location })
            return
          }
          owners.set(name, owner)
        }
        if (!visited.has(target.node)) {
          visited.add(target.node)
          checkNested(target)
        }
      }

      function checkContent(body, wanted) {
        for (const mediaType of childrenOf(follow(ctx, body), 'content')) {
          const schema = child(mediaType, 'schema')
          if (schema.node) {
            checkSchema(schema, { valid: (name) => name === wanted, wanted, always: isJson(mediaType.key) })
          } else {
            ctx.report({ message: `Add a schema: ${wanted}.`, location: mediaType.location })
          }
        }
      }

      const root = { node: operation, location: ctx.location }
      if (operation.requestBody) {
        checkContent(child(root, 'requestBody'), `${owner}Request`)
      }
      for (const response of childrenOf(root, 'responses')) {
        if (!isError(response.key)) {
          checkContent(response, `${owner}Response`)
        }
      }
    },
  }
}

function problemErrors() {
  return {
    Operation(operation, ctx) {
      for (const response of childrenOf({ node: operation, location: ctx.location }, 'responses')) {
        const { node } = follow(ctx, response)
        if (!isError(response.key) || !isObject(node)) {
          continue
        }
        const mediaTypes = Object.keys(node.content ?? {})
        const schema = node.content?.['application/problem+json']?.schema
        if (mediaTypes.length !== 1 || !schema || componentName(schema) !== 'Problem') {
          ctx.report({
            message: `Return the error ${response.key} only as application/problem+json with the Problem schema.`,
            location: response.location,
          })
        }
      }
    },
  }
}

function checkId(name, schema, ctx) {
  if (/^id$|Id$/.test(name) && follow(ctx, schema).node?.format !== 'uuid') {
    ctx.report({
      message: `Give ${name} the type string with format uuid: the API shows public ids, never a primary key.`,
      location: schema.location,
    })
  }
}

function uuidIds() {
  return {
    Parameter(parameter, ctx) {
      checkId(parameter.name, child({ node: parameter, location: ctx.location }, 'schema'), ctx)
    },
    Schema(schema, ctx) {
      for (const property of childrenOf({ node: schema, location: ctx.location }, 'properties')) {
        checkId(property.key, property, ctx)
      }
    },
  }
}

export default function contractRules() {
  return {
    id: 'contract',
    rules: {
      oas3: {
        'operation-tag': operationTag,
        'own-schemas': ownSchemas,
        'problem-errors': problemErrors,
        'uuid-ids': uuidIds,
      },
    },
  }
}
