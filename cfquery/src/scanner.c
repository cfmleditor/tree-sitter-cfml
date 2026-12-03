#include "../../common/scanner.h"

// Must match the number of `externals` in the cfquery grammar (23 in
// common/define-grammar.js). Fails the build if a token is added to or removed
// from the cfquery block of TokenType without updating the grammar.
// Uses a C89-portable typedef check because MSVC under node-gyp compiles C
// without /std:c11 (where _Static_assert is unavailable).
typedef char cfquery_external_count_assert[(CFQUERY_EXTERNAL_COUNT == 23) ? 1 : -1];

void *tree_sitter_cfquery_external_scanner_create() {
    Scanner *scanner = (Scanner *)ts_calloc(1, sizeof(Scanner));
    return scanner;
}

bool tree_sitter_cfquery_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (!external_scanner_scan(payload, lexer, valid_symbols, CFQUERY_EXTERNAL_COUNT, true)) {
        return false;
    }
    // The shared scanner also yields tokens for tags this dialect's grammar does
    // not declare (`<cfscript>`, `<cfquery>`, ...). Refusing them is safe: the
    // runtime discards the scan's tag-stack changes when no token is returned (#187).
    // That holds because ts_parser__lex deserializes the scanner before every
    // external scan and serializes only after one that found a token. Scanner state
    // kept outside serialize/deserialize would not be rolled back, so do not add any.
    return lexer->result_symbol < CFQUERY_EXTERNAL_COUNT;
}

unsigned tree_sitter_cfquery_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;
    return serialize(scanner, buffer, true);
}

void tree_sitter_cfquery_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;
    deserialize(scanner, buffer, length, true);
}

void tree_sitter_cfquery_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    for (unsigned i = 0; i < scanner->tags.size; i++) {
        tag_free(&scanner->tags.contents[i]);
    }
    array_delete(&scanner->tags);

    for (unsigned i = 0; i < scanner->cf_tags.size; i++) {
        tag_free(&scanner->cf_tags.contents[i]);
    }
    array_delete(&scanner->cf_tags);
    ts_free(scanner);
}
