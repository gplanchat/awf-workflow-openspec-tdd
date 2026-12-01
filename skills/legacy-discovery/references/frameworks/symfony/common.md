# Symfony, 5.0 to 7.x

Applies to: 5.0 to 7.4. Detected by: `symfony/framework-bundle` or `symfony/http-kernel` in `composer.lock`; the
version is the one of `symfony/framework-bundle` when both are present, because other frameworks (Laravel, Drupal)
also depend on `symfony/http-kernel`.
Extends: nothing.

Every command below runs as `php bin/console <command>` from the directory that holds `composer.json`, in the `dev`
environment with debug enabled (the default of `bin/console` when `APP_ENV` and `APP_DEBUG` are unset). The `debug:*`
commands, `list` and `doctrine:mapping:info` compile the container; a project whose container does not compile gives
no output, and the error goes to stderr.

## Entry points

HTTP routes are declared in:

- `config/routes.yaml` and `config/routes/**/*.{yaml,yml,xml,php}`, with `when@<env>` blocks or per-environment
  directories (`config/routes/dev/`);
- controller classes, through route annotations or attributes that a `resource:` entry of those files imports (the
  import type differs by version, see the group sheet);
- bundles: `src/**/Resources/config/routing*`, `src/**/Resources/config/routes*`, and the `routing.yaml` (or `.xml`)
  of vendor bundles imported with `@BundleName/...`. Projects upgraded from Symfony 3 or 4 keep this layout;
- the kernel itself, in `configureRoutes()` of a class that uses `MicroKernelTrait`.

Resolved form: `debug:router --format=json`. Formats: `txt` (default), `xml`, `json`, `md`. The JSON output is an
object keyed by route name; each value holds `path`, `pathRegex`, `host`, `hostRegex`, `scheme`, `method`, `class`,
`defaults` (with `_controller`, the `Class::method` or service id of the controller), `requirements` and `options`.
`debug:router <name> --format=json` gives one route.

Console commands: `list --format=json` (formats `txt`, `xml`, `json`, `md`). It gives the name, description,
arguments and options of each command, without the class. The classes come from
`debug:container --tag=console.command --format=json`.

Message consumers: `debug:messenger [bus]` lists, per bus, each message class and the handlers that receive it. It has
no `--format` option; the output is text. The JSON route is `debug:container --tag=messenger.message_handler
--format=json`, whose tag attributes carry `handles`, `bus`, `method` and `from_transport` when the declaration sets
them (unverified for `handles`, `bus` and `method`). Transports and the routing of messages to transports are in `config/packages/messenger.yaml` (or `.xml`,
`.php`) under `framework.messenger`.

Cron jobs: Symfony has no cron registry before the Scheduler component (see the group sheets). Commands run by cron
are in the crontab of the host or the container, in deployment files (`Dockerfile`, `docker-compose*.yml`,
`supervisord*.conf`, CI files), or in a third-party bundle.

Dispatch that the commands above do not see (`git grep -P` patterns):

- A controller that hands the request to another controller: `git grep -P -n -e '->forward\('`.
- Sub-requests from Twig: `git grep -P -n -e 'render\(\s*controller\(' -e 'render_esi\(' -e 'render_hinclude\(' -- templates/`.
- Hand-made sub-requests: `git grep -P -n -e 'HttpKernelInterface::SUB_REQUEST'`.
- A command that runs another command: `git grep -P -n -e 'new ArrayInput\(' -e '->find\(.*\)->run\('`.
- Event or message dispatch, joined with the Events section and `debug:messenger`: `git grep -P -n -e '->dispatch\('`.
- A process started from PHP, often `bin/console`: `git grep -P -n -e 'new Process\(' -e 'Process::fromShellCommandline\('`.
- Legacy front scripts beside `public/index.php`: `git grep -P -n -e '\$_(GET|POST|REQUEST)\[' -- public/`.

## Services and injection

Services are declared in `config/services.yaml` (or `.xml`, `.php`), `config/services_<env>.yaml`,
`config/packages/**`, the `Resources/config/` directory of each bundle, and through PHP attributes on classes. The
`resource:` entry of `config/services.yaml` registers every class of `src/` as a service whose id is its class name,
with `autowire` and `autoconfigure` as set in `_defaults`. Autoconfiguration adds tags from interfaces
(`EventSubscriberInterface`, `Command`) and from attributes (see the group sheets).

Resolved container: `debug:container --format=json` (formats `txt`, `xml`, `json`, `md`). The output holds
`definitions` (keyed by service id, with `class`, `public`, `synthetic`, `lazy`, `shared`, `abstract`, `autowire`,
`autoconfigure`, `tags`, and `factory` or `file` when set), `aliases` (with `service`) and `services` (services
instantiated outside a definition). The arguments of each definition appear in the JSON with `--show-arguments` up to
7.2, and always from 7.3. `--show-hidden` adds the services whose id starts with a dot. Other options: `--tags`,
`--tag=<name>`, `--parameters`, `--types`, `--env-vars`, `--deprecations` (5.4 and later).

Autowiring candidates: `debug:autowiring [search] --all`. It has no `--format` option; the output is text. The JSON
route is `debug:container --types --format=json`, which keeps the definitions whose id is a class or interface name.

Compiled file: with debug enabled, the kernel writes the whole container as XML to
`<build dir>/<container class>.xml`, where the build dir defaults to `var/cache/<env>/`. The container class is the
kernel class with `\` replaced by `_`, then the environment with an uppercase first letter, then `Debug` when debug is
on, then `Container`. The XML lists every definition with its class, arguments, tags and calls, without running the
console.

## String identifiers to classes

| String | Resolves through | Tool |
|---|---|---|
| Service id (`'app.mailer'`, `'@app.mailer'` in YAML) | Definition `class`, or alias `service` then its definition | `debug:container <id> --format=json` |
| Route name (`'app_product_show'` in `generateUrl`, `redirectToRoute`, `path()`) | `defaults._controller` of the route | `debug:router <name> --format=json` |
| Controller string (`'App\Controller\ProductController::show'`, or a service id followed by `::method`) | Class and method, or service definition | Class map, `debug:container` |
| Command name (`'app:import'`) | Service tagged `console.command` with attribute `command` | `debug:container --tag=console.command --format=json` |
| Event name (`'kernel.request'`, `'app.order.placed'`, or an event class name) | Listeners of that event | `debug:event-dispatcher <name> --format=json` |
| Message class | Handlers per bus | `debug:messenger`, `debug:container --tag=messenger.message_handler --format=json` |
| Parameter (`'%app.dir%'`, `getParameter('app.dir')`) | Value in the compiled container | `debug:container --parameter=<name> --format=json` |
| Class name in a string | File | `vendor/composer/autoload_classmap.php` |

Worked example: a template calls `path('app_order_show')`. `debug:router app_order_show --format=json` gives
`"defaults": {"_controller": "App\\Controller\\OrderController::show"}`. The class map maps
`App\Controller\OrderController` to `src/Controller/OrderController.php`, and `debug:container
'App\Controller\OrderController' --format=json` gives its tags and, with arguments shown, the services injected into it.

Class map: `composer dump-autoload -o` (`--optimize`) converts the PSR-4 and PSR-0 rules into class map rules and writes
`vendor/composer/autoload_classmap.php`, an array of class name to file path. `--classmap-authoritative` (`-a`) also
stops the autoloader from looking for classes outside that map. The command rewrites files under `vendor/`; it changes
no tracked file when `vendor/` is ignored.

Container compiled for the example kernel `App\Kernel`, environment `dev`, debug on:
`var/cache/dev/App_KernelDevDebugContainer.xml`.

Doctrine entities, the write targets: `doctrine:mapping:info` (DoctrineBundle) lists every mapped entity class per
entity manager, as text; it has `--em` and no `--format` option. `doctrine:mapping:describe <entity>` gives the
fields, associations and lifecycle callbacks of one entity. Mapping is declared as annotations or attributes on the
entity, or in `config/doctrine/*.orm.xml` and `src/**/Resources/config/doctrine/*.orm.{xml,yml}`, as set by
`doctrine.orm.mappings` in `config/packages/doctrine.yaml`.

## Magic accessors

Symfony writes state through string keys in these places:

- Form fields mapped to an object through the PropertyAccess component. The field name, or its `property_path`
  option, is the property written on `data_class`: `git grep -P -n -e "->add\(\s*'" -- src/Form` and
  `git grep -P -n -e "'property_path'\s*=>"`.
- `PropertyAccessor::setValue()`, whose second argument is a property path (`'address.city'`, `'[key]'`):
  `git grep -P -n -e '->setValue\(\s*\$\w+,\s*'`.
- Serializer denormalization into an entity, keyed by the input payload: `git grep -P -n -e 'denormalize\(' -e
  '->deserialize\(' -e 'OBJECT_TO_POPULATE'`.
- Request and session bags, keyed by the bag key: `git grep -P -n -e "->(attributes|request|query|headers|cookies)->set\(\s*'"
  -e "getSession\(\)->set\(\s*'" -e "\\\$session->set\(\s*'"`.
- Doctrine DQL and query builder writes, which change an entity field without a setter: `git grep -P -n -e
  "->set\(\s*'[a-z]+\.\w+'"` and `git grep -P -n -i -e 'UPDATE\s+[A-Z][\\\w]+\s+[a-z]+\s+SET'`.
- PHP magic methods, keyed by any string: `git grep -P -n -e 'function (__set|__call|__get|offsetSet)\('`.

The Form component and the Serializer write through setters, `add*`/`remove*` methods or public properties; static
analysis of setter references misses these calls, because the property name is a string.

## Events and observers

Listeners and subscribers are declared:

- as services tagged `kernel.event_listener` (attributes `event`, `method`, `priority`, `dispatcher`);
- as classes that implement `EventSubscriberInterface`, autoconfigured with the tag `kernel.event_subscriber`; the
  events are the keys of the array that `getSubscribedEvents()` returns;
- through the `#[AsEventListener]` attribute (5.3 and later, see the group sheets).

Resolved form: `debug:event-dispatcher --format=json` (formats `txt`, `xml`, `json`, `md`). The output is an object
keyed by event name; each listener has `type`, `class` and `name` for a method (or `name` alone for a
function), `static`, and `priority`. `debug:event-dispatcher <name>`
filters on one event, or on every event whose name contains the string.

Doctrine events do not go through the Symfony dispatcher and are absent from `debug:event-dispatcher`. They are
declared as services tagged `doctrine.event_listener`, `doctrine.event_subscriber` or `doctrine.orm.entity_listener`,
through the DoctrineBundle attributes `#[AsDoctrineListener]` and `#[AsEntityListener]`, and as lifecycle callbacks on
the entity (`HasLifecycleCallbacks` with `PrePersist`, `PreUpdate`, `PostLoad` and the other callbacks). Resolved form:
`debug:container --tag=doctrine.event_listener --format=json`, the same for the two other tags, and
`doctrine:mapping:describe <entity>` for lifecycle callbacks. `git grep -P -n -e 'HasLifecycleCallbacks'`
finds the entities that declare callbacks.

Messenger handlers are the observers of messages; see Entry points.

## Data stored in the database

Symfony itself keeps no structure or configuration in the database: the whitelist is empty. Routes, services,
listeners and the Doctrine mapping all come from files.

Tables that some components create, under configurable names (defaults shown), hold runtime data or secrets and stay
outside the whitelist:

| Table | Component | Holds |
|---|---|---|
| `sessions` | `PdoSessionHandler` | Session data (secret) |
| `rememberme_token` | `DoctrineTokenProvider` | Remember-me tokens (secret) |
| `messenger_messages` | Doctrine transport of Messenger | Queued message bodies, which can hold customer data |
| `cache_items` | `DoctrineDbalAdapter`, `PdoAdapter` | Cache entries |
| `lock_keys` | `DoctrineDbalStore` | Lock keys |

The actual names come from `framework.session.handler_id` and the handler arguments, the DSN option `table_name` of a
`doctrine://` transport, and the `db_table` option of the cache adapter and lock store.

## Version bounds

- 5.0: floor of the sheets; `debug:router`, `debug:container` (with `--show-arguments` and `--format`),
  `debug:event-dispatcher`, `debug:autowiring` and `debug:messenger` exist, `list --format` exists:
  https://github.com/symfony/symfony/blob/5.0/src/Symfony/Bundle/FrameworkBundle/Command/ContainerDebugCommand.php,
  https://github.com/symfony/symfony/blob/5.0/src/Symfony/Bundle/FrameworkBundle/Command/RouterDebugCommand.php,
  https://github.com/symfony/symfony/blob/5.0/src/Symfony/Bundle/FrameworkBundle/Command/EventDispatcherDebugCommand.php,
  https://github.com/symfony/symfony/blob/5.0/src/Symfony/Component/Messenger/Command/DebugCommand.php
- 5.0 to 7.4: `debug:autowiring` takes only `search` and `--all`, `debug:messenger` only `bus`, without `--format`:
  https://github.com/symfony/symfony/blob/7.4/src/Symfony/Bundle/FrameworkBundle/Command/DebugAutowiringCommand.php,
  https://github.com/symfony/symfony/blob/7.4/src/Symfony/Component/Messenger/Command/DebugCommand.php
- 5.0 to 7.4: `list --format` takes `txt`, `xml`, `json`, `md`:
  https://github.com/symfony/symfony/blob/7.4/src/Symfony/Component/Console/Command/ListCommand.php
- 5.0 to 7.4: the container class name formula:
  https://github.com/symfony/symfony/blob/7.4/src/Symfony/Component/HttpKernel/Kernel.php
- 5.2: the XML dump moves from `%kernel.cache_dir%` to `%kernel.build_dir%` (same directory unless the kernel
  overrides `getBuildDir()`):
  https://github.com/symfony/symfony/blob/5.1/src/Symfony/Bundle/FrameworkBundle/DependencyInjection/FrameworkExtension.php,
  https://github.com/symfony/symfony/blob/5.2/src/Symfony/Bundle/FrameworkBundle/DependencyInjection/FrameworkExtension.php
- Composer: `dump-autoload --optimize` and `--classmap-authoritative`:
  https://getcomposer.org/doc/03-cli.md#dump-autoload-dumpautoload,
  https://getcomposer.org/doc/articles/autoloader-optimization.md; the file name `autoload_classmap.php`:
  https://github.com/composer/composer/blob/main/src/Composer/Autoload/AutoloadGenerator.php
- DoctrineBundle 2.19 and 3.x: `doctrine:mapping:info` (option `--em` only) and `doctrine:mapping:describe`:
  https://github.com/doctrine/DoctrineBundle/blob/2.19.x/config/orm.php,
  https://github.com/doctrine/orm/blob/2.20.x/src/Tools/Console/Command/InfoCommand.php. Older DoctrineBundle
  versions: `doctrine:mapping:describe` (unverified).
- Doctrine ORM 3.9: `doctrine:mapping:describe --format=json` (formats `text`, `json`); the first ORM version with
  this option (unverified):
  https://github.com/doctrine/orm/blob/3.9.x/src/Tools/Console/Command/MappingDescribeCommand.php
- `#[AsDoctrineListener]` and `#[AsEntityListener]` exist in DoctrineBundle 2.19; the version that adds them
  (unverified): https://github.com/doctrine/DoctrineBundle/tree/2.19.x/src/Attribute
- Default table names `sessions`, `rememberme_token` (checked on 5.4, 6.4, 7.4), `messenger_messages`, `cache_items`,
  `lock_keys` (checked on 6.4; other versions unverified):
  https://github.com/symfony/symfony/blob/6.4/src/Symfony/Component/HttpFoundation/Session/Storage/Handler/PdoSessionHandler.php,
  https://github.com/symfony/symfony/blob/6.4/src/Symfony/Bridge/Doctrine/Security/RememberMe/DoctrineTokenProvider.php,
  https://github.com/symfony/symfony/blob/6.4/src/Symfony/Component/Messenger/Bridge/Doctrine/Transport/Connection.php,
  https://github.com/symfony/symfony/blob/6.4/src/Symfony/Component/Cache/Adapter/DoctrineDbalAdapter.php,
  https://github.com/symfony/symfony/blob/6.4/src/Symfony/Component/Lock/Store/DoctrineDbalStore.php
