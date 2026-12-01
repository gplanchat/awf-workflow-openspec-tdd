# PHP without a framework, every version

Applies to: a PHP directory where no framework of `frameworks.yaml` is detected, and any PHP version outside every
group of a detected framework. Detected by: `*.php` files and no framework package in `composer.lock` (or no
`composer.lock`). Extends: nothing.

## Entry points

A script without a framework is reached in four ways. Each one is a dispatch point: every branch is a candidate use
case, with its discriminant.

- Files served directly by the web server: every `*.php` file under the document root that a URL can reach. The
  document root and the rewrites come from `.htaccess` (`RewriteRule`, `DirectoryIndex`, `FallbackResource`) and from
  the nginx `location` blocks or the Apache virtual host when the repository holds them.
- A front controller that dispatches on a request value: `$_GET['action']`, `$_REQUEST['page']`, a field of `$_POST`,
  `$_SERVER['REQUEST_METHOD']`, `$_SERVER['PATH_INFO']` or `$_SERVER['REQUEST_URI']` compared in a `switch`, an
  `if`/`elseif` chain or an array of handlers.
- An `include` or `require` whose path is built from a variable: the variable is the discriminant, and the set of
  files it can reach is the set of use cases.
- Command-line scripts: `$argv`, `$argc`, `getopt()`, and the `crontab` entries that call them.

`git grep -P` patterns:

```text
\$_(GET|POST|REQUEST)\[\s*['"][a-zA-Z_]+['"]\s*\]
\$_SERVER\[\s*['"](REQUEST_METHOD|PATH_INFO|REQUEST_URI|QUERY_STRING)['"]\s*\]
\b(include|require)(_once)?\s*\(?\s*[^'";]*\$
\$argv|\$argc|\bgetopt\s*\(
^\s*RewriteRule\s
^\s*location\s
```

## Services and injection

No container. Dependencies come from global variables (`global $db;`, `$GLOBALS['config']`), static registries,
singletons (`::getInstance()`), and files included at the top of each script (`config.php`, `init.php`,
`bootstrap.php`). The include graph of each entry point is its wiring: follow `include`/`require` from the entry point
to the files it loads.

```text
\bglobal\s+\$
\$GLOBALS\[
::getInstance\s*\(
```

## String identifiers to classes

- Composer class map: `composer dump-autoload -o` writes `vendor/composer/autoload_classmap.php`, which maps every
  class to its file. Without Composer, the autoloader registered by `spl_autoload_register` holds the convention
  (often `str_replace('_', '/', $class) . '.php'`): read it and apply it to the string literals.
- Dynamic sites: `new $class`, `$class::method()`, `call_user_func`, `call_user_func_array`, `$object->$method()`,
  `[$object, 'method']` callables, `class_exists`, `method_exists`, `function_exists`.

```text
\bnew\s+\$
\$[a-zA-Z_]+::
call_user_func(_array)?\s*\(
->\$[a-zA-Z_]+\s*\(
```

## Magic accessors

`__get`, `__set`, `__call`, `__callStatic`, `ArrayAccess` (`offsetGet`, `offsetSet`), and plain arrays used as
records (`$row['status'] = ...`). A write through a magic method or an array key is found by text search on its key:
the finding says so.

```text
function\s+__(get|set|call|callStatic)\s*\(
function\s+offset(Get|Set|Unset)\s*\(
\[\s*['"][a-z_]+['"]\s*\]\s*=[^=]
\bUPDATE\s+[`"]?[a-z_]+
\bINSERT\s+INTO\s+[`"]?[a-z_]+
```

## Events and observers

No dispatcher. Hooks, when they exist, are arrays of callables filled at include time and called in a loop; search for
the array name once found.

## Data stored in the database

No framework table. The schema (`SHOW CREATE TABLE`, `pg_dump --schema-only`, or the SQL files of the repository) is
the structure; no table is read beyond its columns.

## Version bounds

None: this sheet holds for every PHP version. Syntax that changes the patterns above (short array syntax since PHP 5.4,
`match` since PHP 8.0) is covered by the patterns as written, except `match`, whose arms are a dispatch point to search
with `\bmatch\s*\(`.
