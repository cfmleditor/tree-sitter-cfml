// #187: the shared scanner used to return tokens for tags the cfquery grammar
// does not declare (<cfscript>, <cfquery>, ...), which indexed past the external
// symbol map. The CLI corpus runner cannot pin a tree that contains an ERROR, and
// the old scanner did not crash there, so the trees are pinned here instead:
// the old scanner produced different ones (stray ERROR nodes, a swallowed
// operator), which is what this catches.
const assert = require('node:assert');
const {test} = require('node:test');

const Parser = require('tree-sitter');

const cases = [
  ['SELECT a <cfscript>x = 1;</cfscript>',
    '(program (query_keyword) (query_identifier) (ERROR (identifier)) (query_operator) (query_assignment_expression left: (query_identifier) right: (query_number (number))) (query_semicolon) (erroneous_cf_end_tag (erroneous_cf_end_tag_name)))'],
  ['SELECT a <cfsavecontent variable="v">x</cfsavecontent>',
    '(program (query_keyword) (query_identifier) (ERROR (identifier) (identifier)) (query_operator) (query_comparison_expression left: (double_quoted_query_value (query_value)) right: (query_identifier)) (erroneous_cf_end_tag (erroneous_cf_end_tag_name)))'],
  ['SELECT a <cffunction name="f">',
    '(program (query_keyword) (query_identifier) (ERROR (identifier) (identifier)) (query_operator) (query_comparison_expression left: (double_quoted_query_value (query_value)) right: (MISSING text)))'],
  ['SELECT a <cfquery name="q">SELECT 1</cfquery>',
    '(program (query_keyword) (query_identifier) (ERROR (identifier) (identifier)) (query_operator) (query_comparison_expression left: (double_quoted_query_value (query_value)) right: (query_keyword)) (query_number (number)) (erroneous_cf_end_tag (erroneous_cf_end_tag_name)))'],
];

for (const [input, expected] of cases) {
  test(`cfquery refuses tokens it does not declare: ${input}`, () => {
    const parser = new Parser();
    parser.setLanguage(require('./cfquery'));
    assert.strictEqual(parser.parse(input).rootNode.toString(), expected);
  });
}
