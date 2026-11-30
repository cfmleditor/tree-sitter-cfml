// A NUL byte (`\0`) is ordinary content. These tests live here rather than in
// corpus files because a literal NUL makes git treat the whole file as binary.
//
// tree-sitter reads end of input as a lookahead of 0, and a NUL byte reads the
// same, so two things stopped at one:
//
// - the external scanners' loops, which ran `while (lexer->lookahead)`: one
//   `'\0'` in a JavaScript string turned everything from `<script>` to the end
//   of the file into a single ERROR, and a `<cfscript>` or `<cfquery>` body, a
//   CFML comment or a run of HTML text ended at the byte. They test `eof()` now.
// - the generated lexer, which renders a negated character class as `lookahead
//   != 0 && …`, so `/[^"#]+/` stopped at the byte and the string around it was
//   an error. The grammars write those classes with `anyBut()`, which gives NUL
//   a transition of its own.
//
// Each case parses with a NUL exactly as it does with `\x01`, another control
// character with no meaning in CFML, and without an error.

const assert = require('node:assert');
const {test} = require('node:test');

const Parser = require('tree-sitter');
const languages = require('.');

/**
 * @param {'cfml'|'cfscript'|'cfquery'} language
 * @param {string} source
 * @returns {object} the root node
 */
function parse(language, source) {
  const parser = new Parser();
  parser.setLanguage(languages[language]);
  return parser.parse(source).rootNode;
}

/**
 * Parse `template` with its one `@` replaced by a NUL byte, and again by
 * `\x01`, and require the same tree from both, with no error in it.
 *
 * @param {'cfml'|'cfscript'|'cfquery'} language
 * @param {string} template
 * @returns {object} the root node of the NUL parse
 */
function assertNulIsContent(language, template) {
  assert.strictEqual(template.split('@').length, 2, template);
  const withNul = parse(language, template.replace('@', '\0'));
  const withControl = parse(language, template.replace('@', '\x01'));
  assert.ok(!withControl.hasError, `control parse: ${withControl.toString()}`);
  assert.ok(!withNul.hasError, withNul.toString());
  assert.strictEqual(withNul.toString(), withControl.toString());
  return withNul;
}

/**
 * The text of every node of `type` under `root`.
 *
 * @param {object} root
 * @param {string} type
 * @returns {string[]}
 */
function texts(root, type) {
  return root.descendantsOfType(type).map((n) => n.text);
}

test('cfml: a NUL byte in a script element is script text', () => {
  const root = parse('cfml', '<script>\nvar a = $(x).val() + \'\0\' + $(y).val();\n</script>\n<p>after</p>\n');
  assert.ok(!root.hasError, root.toString());
  assert.deepStrictEqual(texts(root, 'script_text'), ['\nvar a = $(x).val() + \'\0\' + $(y).val();\n']);
  assert.deepStrictEqual(texts(root, 'element'), ['<p>after</p>']);
});

test('cfml: a NUL byte in a style element is style text', () => {
  const root = parse('cfml', '<style>a:after { content: "\0"; }</style>\n<p>after</p>\n');
  assert.ok(!root.hasError, root.toString());
  assert.deepStrictEqual(texts(root, 'style_text'), ['a:after { content: "\0"; }']);
});

test('cfml: a hash expression after a NUL byte inside cfoutput is still read', () => {
  const root = parse('cfml', '<cfoutput><script>var a = "\0"; var b = #x#;</script></cfoutput>\n');
  assert.ok(!root.hasError, root.toString());
  assert.deepStrictEqual(texts(root, 'hash_expression'), ['#x#']);

  const text = assertNulIsContent('cfml', '<cfoutput><p>a@b #x#</p></cfoutput>\n');
  assert.deepStrictEqual(texts(text, 'hash_expression'), ['#x#']);
});

test('cfml: a NUL byte in HTML text is text', () => {
  const root = assertNulIsContent('cfml', '<p>a@b</p>\n<p>after</p>\n');
  assert.deepStrictEqual(texts(root, 'html_text'), ['a\0b', 'after']);
  assertNulIsContent('cfml', 'a@b\n<p>after</p>\n');
  assertNulIsContent('cfml', '<textarea>a@b</textarea>\n<p>after</p>\n');
  assertNulIsContent('cfml', '<cffunction name="f">a@b<cfreturn 1></cffunction>\n<p>after</p>\n');
  assertNulIsContent('cfml', '<cfsavecontent variable="x"><script>var a = "a@b";</script></cfsavecontent>\n');
  assertNulIsContent('cfml', '<cfxml variable="x"><a>a@b</a></cfxml>\n<p>after</p>\n');
  assertNulIsContent('cfml', '<![CDATA[ a@b ]]>\n<p>after</p>\n');
  assertNulIsContent('cfml', '<!DOCTYPE a@b>\n<p>after</p>\n');
});

test('cfml: a NUL byte in an attribute value is part of the value', () => {
  const root = assertNulIsContent('cfml', '<p title="a@b">x</p>\n');
  assert.deepStrictEqual(texts(root, 'attribute_value'), ['a\0b']);
  assertNulIsContent('cfml', '<p title=\'a@b\'>x</p>\n');
  assertNulIsContent('cfml', '<p title=a@b>x</p>\n');
  assertNulIsContent('cfml', '<cfoutput><p title="#x#a@b">x</p></cfoutput>\n');

  const cf = assertNulIsContent('cfml', '<cfparam name="a@b" default="1">\n<p>after</p>\n');
  assert.deepStrictEqual(texts(cf, 'attribute_value'), ['a\0b', '1']);
  assertNulIsContent('cfml', '<cfparam name=\'a@b\' default="1">\n');
  assertNulIsContent('cfml', '<cfparam name=a@b default="1">\n');
});

test('cfml: a NUL byte in a comment is part of the comment', () => {
  const root = assertNulIsContent('cfml', '<!--- a@b --->\n<p>after</p>\n');
  assert.deepStrictEqual(texts(root, 'cf_comment'), ['<!--- a\0b --->']);
  assertNulIsContent('cfml', '<!-- a@b -->\n<p>after</p>\n');
  assertNulIsContent('cfml', '<cfcomponent>\n<!--- a@b --->\n<cffunction name="f"></cffunction>\n</cfcomponent>\n');
  assertNulIsContent('cfml', '<cfset x = 1 /* a@b */>\n<p>after</p>\n');
  assertNulIsContent('cfml', 'component {\n // a@b\n function f() { return 1; }\n}\n');
});

test('cfml: a NUL byte in a string is part of the string', () => {
  const root = assertNulIsContent('cfml', '<cfset x = "a@b">\n<p>after</p>\n');
  assert.deepStrictEqual(texts(root, 'string_fragment'), ['a\0b']);
  assertNulIsContent('cfml', '<cfset x = \'a@b\'>\n');
  assertNulIsContent('cfml', '<cfif x EQ "a@b">y</cfif>\n');
  assertNulIsContent('cfml', '<cfoutput>#"a@b"#</cfoutput>\n');
  assertNulIsContent('cfml', 'component {\n function f() { return "a@b"; }\n}\n');
});

test('cfml + cfscript: a NUL byte in a <cfscript> string', () => {
  // The body is one token to the cfml grammar, which the NUL used to end; the
  // cfscript grammar parses it as an injection.
  const body = 'x = "a@b";\ny = 1;\n';
  const root = assertNulIsContent('cfml', `<cfscript>\n${body}</cfscript>\n<p>after</p>\n`);
  assert.deepStrictEqual(texts(root, 'cf_script_content'), [body.replace('@', '\0')]);
  const script = assertNulIsContent('cfscript', body);
  assert.deepStrictEqual(texts(script, 'string_fragment'), ['a\0b']);
  assertNulIsContent('cfscript', 'x = \'a@b\';\n');
});

test('cfml + cfquery: a NUL byte in a <cfquery> SQL string literal', () => {
  const sql = 'SELECT \'a@b\' FROM t WHERE x = #y#';
  const root = assertNulIsContent('cfml', `<cfquery name="q">${sql}</cfquery>\n<p>after</p>\n`);
  assert.deepStrictEqual(texts(root, 'cf_query_content'), [sql.replace('@', '\0')]);
  const query = assertNulIsContent('cfquery', sql);
  assert.deepStrictEqual(texts(query, 'query_value'), ['a\0b']);
  assertNulIsContent('cfquery', 'SELECT "a@b" FROM t\n');
  assertNulIsContent('cfquery', 'SELECT [a@b] FROM t\n');
  assertNulIsContent('cfquery', 'SELECT `a@b` FROM t\n');
  assertNulIsContent('cfquery', 'SELECT a -- a@b\nFROM t\n');
  assertNulIsContent('cfquery', 'SELECT a /* a@b */ FROM t\n');
});

test('cfscript: a NUL byte in a cfscript-only file', () => {
  const root = assertNulIsContent('cfscript', 'x = "a@b";\ny = 1;\n');
  assert.deepStrictEqual(texts(root, 'string_fragment'), ['a\0b']);
  assertNulIsContent('cfscript', 'x = "a@b #y#";\n');
  assertNulIsContent('cfscript', 'x = `a@b`;\n');
  assertNulIsContent('cfscript', 'x = /a@b/;\ny = 1;\n');
  assertNulIsContent('cfscript', 'component {\n function f() { return "a@b"; }\n}\n');
  assertNulIsContent('cfscript', 'q = queryExecute(\'SELECT a@b FROM t\');\ny = 1;\n');
  assertNulIsContent('cfscript', 'x = 1;\n```<p>a@b</p>```\ny = 2;\n');
  assertNulIsContent('cfscript', 'x = java { public class C { String s = "a@b"; } };\ny = 1;\n');
  assertNulIsContent('cfscript', 'component {\n<!--- a@b --->\n function f() {}\n}\n');

  const comment = assertNulIsContent('cfscript', '// a@b\nx = 1;\n');
  assert.deepStrictEqual(texts(comment, 'comment'), ['// a\0b']);
  assertNulIsContent('cfscript', '/* a@b */\nx = 1;\n');
  assertNulIsContent('cfscript', '/** a@b */\nx = 1;\n');
  // After a run of stars, which is where the block comment's pattern splits.
  assertNulIsContent('cfscript', '/* **@ * */\nx = 1;\n');
});

test('a NUL byte at the end of unterminated input does not hang', () => {
  // Real end of input must still end every scan: `eof()` and a 0 lookahead
  // agree there.
  for (const source of ['<script>a\0', '<script>\0', '<script>a</scr\0', '<style>\0\0']) {
    assert.ok(parse('cfml', source).hasError, JSON.stringify(source));
  }
  const sources = {
    cfml: [
      '<p>a\0', '<p title="a\0', '<!--- a\0', '<!-- a\0', '<cfscript>x = "\0',
      '<cfquery name="q">SELECT \'\0', '<cfset x = "\0', '<cfoutput>#"\0', '<cfoutput><script>\0',
      'component { // \0', '<![CDATA[\0',
    ],
    cfscript: ['x = "\0', '// \0', '/* \0', '/* *\0', 'x = `\0', 'x = /\0', 'q = queryExecute("\0', '```\0'],
    cfquery: ['SELECT \'\0', 'SELECT "\0', 'SELECT [\0', 'SELECT a -- \0', 'SELECT a /* \0'],
  };
  for (const [language, list] of Object.entries(sources)) {
    for (const source of list) {
      // Returning at all is the test; the tree must also cover the input.
      assert.strictEqual(parse(language, source).endIndex, source.length, `${language}: ${JSON.stringify(source)}`);
    }
  }
});
