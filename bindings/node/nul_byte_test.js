// A NUL byte in raw `<script>` / `<style>` text. It lives here rather than in a
// corpus file because a literal NUL makes git treat the whole file as binary.
//
// The scanner's raw-text loop ran `while (lexer->lookahead)`, and a NUL byte is
// a lookahead of 0 just as EOF is, so the text token ended at the NUL and the
// element could not be closed: one `'\0'` in a JavaScript string turned
// everything from `<script>` to `</script>` into a single ERROR.

const assert = require('node:assert');
const {test} = require('node:test');

const Parser = require('tree-sitter');

/**
 * @param {string} source
 * @returns {object} the root node
 */
function parse(source) {
  const parser = new Parser();
  parser.setLanguage(require('./cfml'));
  return parser.parse(source).rootNode;
}

test('cfml: a NUL byte in a script element is script text', () => {
  const source = '<script>\nvar a = $(x).val() + \'\0\' + $(y).val();\n</script>\n<p>after</p>\n';
  const root = parse(source);
  assert.ok(!root.hasError, root.toString());
  assert.deepStrictEqual(
    root.descendantsOfType('script_text').map((n) => n.text),
    ['\nvar a = $(x).val() + \'\0\' + $(y).val();\n'],
  );
  assert.deepStrictEqual(root.descendantsOfType('element').map((n) => n.text), ['<p>after</p>']);
});

test('cfml: a NUL byte in a style element is style text', () => {
  const root = parse('<style>a:after { content: "\0"; }</style>\n<p>after</p>\n');
  assert.ok(!root.hasError, root.toString());
  assert.deepStrictEqual(root.descendantsOfType('style_text').map((n) => n.text), ['a:after { content: "\0"; }']);
});

test('cfml: a hash expression after a NUL byte inside cfoutput is still read', () => {
  const root = parse('<cfoutput><script>var a = "\0"; var b = #x#;</script></cfoutput>\n');
  assert.ok(!root.hasError, root.toString());
  assert.deepStrictEqual(root.descendantsOfType('hash_expression').map((n) => n.text), ['#x#']);
});

test('cfml: a NUL byte at the end of an unclosed script element does not hang', () => {
  // Real EOF must still end the text: `eof()` and a 0 lookahead agree there.
  for (const source of ['<script>a\0', '<script>\0', '<script>a</scr\0', '<style>\0\0']) {
    assert.ok(parse(source).hasError, JSON.stringify(source));
  }
});
