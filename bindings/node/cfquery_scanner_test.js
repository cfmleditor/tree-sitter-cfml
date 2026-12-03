// #187: the shared scanner used to return tokens for tags the cfquery grammar
// does not declare (<cfscript>, <cfquery>, ...), which indexed past the external
// symbol map. The CLI corpus runner cannot pin a tree that contains an ERROR, and
// the old scanner did not crash there, so one tree is pinned exactly (the old scanner
// produced a different one: stray ERROR nodes), and the rest only have to parse
// to a tree with an error, so a later change to error recovery does not break them.
const assert = require('node:assert');
const {test} = require('node:test');

const Parser = require('tree-sitter');

// Every named node type the cfquery grammar declares. A token the scanner should
// have refused would surface as a node outside this set (the v0.26.29 wasm gave
// the tag name back as an unrelated cf_var node).
const declared = new Set(
  require('../../cfquery/src/node-types.json').filter((n) => n.named).map((n) => n.type),
);
declared.add('ERROR');

/**
 * Collect the named node types in a tree that the grammar does not declare.
 *
 * @param {object} node a tree-sitter syntax node
 * @param {Set<string>} found accumulator
 * @returns {Set<string>} the undeclared types
 */
function undeclaredTypes(node, found = new Set()) {
  if (node.isNamed && !declared.has(node.type)) found.add(node.type);
  for (const child of node.children) undeclaredTypes(child, found);
  return found;
}

const pinned = [
  'SELECT a <cfscript>x = 1;</cfscript>',
  '(program (query_keyword) (query_identifier) (ERROR (identifier)) (query_operator) (query_assignment_expression left: (query_identifier) right: (query_number (number))) (query_semicolon) (erroneous_cf_end_tag (erroneous_cf_end_tag_name)))',
];

const refused = [
  'SELECT a <cfsavecontent variable="v">x</cfsavecontent>',
  'SELECT a <cffunction name="f">',
  'SELECT a <cfquery name="q">SELECT 1</cfquery>',
];

test('cfquery refuses tokens it does not declare: exact tree', () => {
  const parser = new Parser();
  parser.setLanguage(require('./cfquery'));
  assert.strictEqual(parser.parse(pinned[0]).rootNode.toString(), pinned[1]);
});

for (const input of refused) {
  test(`cfquery refuses tokens it does not declare: ${input}`, () => {
    const parser = new Parser();
    parser.setLanguage(require('./cfquery'));
    const root = parser.parse(input).rootNode;
    assert.ok(root.hasError);
    assert.deepStrictEqual([...undeclaredTypes(root)], []);
  });
}
