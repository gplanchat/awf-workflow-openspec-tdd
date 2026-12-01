# Magento 2, 2.0 to 2.4

Applies to: Magento Open Source and Adobe Commerce 2.0 to 2.4.x (groups `2.0-2.1`, `2.2`, `2.3-2.4`). Detected by:
`magento/product-community-edition` or `magento/product-enterprise-edition` in `composer.lock`.
Extends: nothing.

`magento/framework` carries its own version numbers and does not give the product version: 100.0.x for 2.0,
100.1.x for 2.1, 101.0.x for 2.2, 102.0.x for 2.3, 103.0.x for 2.4 (`lib/internal/Magento/Framework/composer.json` at
the tags 2.0.0, 2.1.0, 2.2.0, 2.3.0 and 2.4.0 of https://github.com/magento/magento2). A project cloned from the
`magento/magento2` repository has no product package in `composer.lock`; its root `composer.json` is named
`magento/magento2ce`.

Modules live in `app/code/<Vendor>/<Module>/` and in `vendor/<vendor>/<package>/`; each declares itself in
`registration.php` (`ComponentRegistrar::register()`) and `etc/module.xml`. `app/etc/config.php` lists the modules and
their enabled flag. `app/etc/env.php` holds the database credentials and the encryption key: no step reads it.

Configuration areas: `global`, `frontend`, `adminhtml`, `crontab`, `webapi_rest`, `webapi_soap`, `graphql`
(`Magento\Framework\App\Area`). A file in `etc/` applies to every area; a file in `etc/<area>/` applies to that area
only (https://developer.adobe.com/commerce/php/development/build/dependency-injection-file).

## Entry points

- HTTP: `pub/index.php` (or `index.php` at the root). Storefront and admin routes: `etc/frontend/routes.xml` and
  `etc/adminhtml/routes.xml`, `<router id="standard|admin"><route id="<routeId>" frontName="<frontName>"><module
  name="<Vendor_Module>" before|after="..."/>`. The URL `<frontName>/<controller>/<action>` maps to the class
  `<Vendor>\<Module>\Controller\<Controller>\<Action>` (admin: `Controller\Adminhtml\<Controller>\<Action>`) and its
  `execute()` method. https://developer.adobe.com/commerce/php/development/components/routing
- Custom routers: `di.xml`, type `Magento\Framework\App\RouterList`, argument `routerList`, items with `class`,
  `disable`, `sortOrder` (`app/code/Magento/Cms/etc/frontend/di.xml`).
- Web API: `etc/webapi.xml`, `<route url="/V1/..." method="GET|POST|PUT|DELETE"><service class="<interface>"
  method="<method>"/><resources><resource ref="..."/>`; served under `/rest/<store_code>/` and SOAP.
  https://developer.adobe.com/commerce/php/development/components/web-api/services
- Console: `bin/magento`; commands are registered in `di.xml` on `Magento\Framework\Console\CommandListInterface`,
  argument `commands` (`app/code/Magento/Cron/etc/di.xml`).
- Cron: `etc/crontab.xml`, `<group id="..."><job name="..." instance="<class>" method="<method>"><schedule>` or
  `<config_path>`; groups in `etc/cron_groups.xml`. `bin/magento cron:run [--group]` runs them.
  https://experienceleague.adobe.com/en/docs/commerce-operations/tools/cli-reference/commerce-on-premises

Resolved form. The core has no command that lists routes, web API routes, cron jobs or observers (CLI reference for
2.4.9, URL above). n98-magerun2 (third party, https://github.com/netz98/n98-magerun2) does:
`n98-magerun2.phar route:list [--area=frontend|adminhtml] --format=json`, `n98-magerun2.phar routes:api:list
--format=json`, `n98-magerun2.phar sys:cron:list --format=json`. `--format` takes `csv`, `tsv`, `json`, `json_array`,
`jsonl`, `yaml`, `markdown`, `xml`. Its support of each 2.x line is not stated per command (unverified).

`git grep -P` patterns for dispatch outside the configuration:

- `->forward\(\s*['"]` and `->setPath\(\s*['"]` on result objects (controller to controller).
- `implements\s+\\?Magento\\Framework\\App\\RouterInterface` (custom routers).
- `RewriteRule` lines in `pub/.htaccess` and nginx `location` blocks (`nginx.conf.sample`).

## Services and injection

`di.xml` (global in `etc/`, per area in `etc/<area>/`, plus `app/etc/di.xml`) declares:

- `<preference for="<interface>" type="<class>"/>`;
- `<type name="<class>"><arguments><argument name="..." xsi:type="object|string|array|const|...">`;
- `<virtualType name="<id>" type="<class>">`, a string id with its own arguments and no PHP class;
- `<type name="<class>"><plugin name="..." type="<plugin class>" sortOrder="..." disabled="true|false"/>`.

The files are merged by appending nodes, in the order initial, global, area.
https://developer.adobe.com/commerce/php/development/build/dependency-injection-file

Generated classes: `<Class>Factory`, `<Class>\Proxy`, `<Class>\Interceptor` (a class with at least one plugin),
`*Extension` and `*ExtensionInterface` (extension attributes), created on demand or by `setup:di:compile` in the
generated code directory of the group sheet.

Resolved form, per class: `bin/magento dev:di:info <class> [<area>]` (2.2 and later) prints the preference, the
constructor parameters with their configured values, and the plugins with method and type (`before`, `around`,
`after`), as text tables. Whole container: the compiled metadata of the group sheet, written by
`bin/magento setup:di:compile`. `n98-magerun2.phar dev:di:preferences:list [<area>] --format=json` lists preferences.

## String identifiers to classes

The object manager takes a string that is a class name, an interface name (resolved through `preference`), or a
virtual type name (resolved through `virtualType/@type`, recursively). `ObjectManager::getInstance()` and
`$objectManager->get()` (shared instance) or `->create()` (new instance) accept the same strings. In `di.xml`,
`xsi:type="object"` arguments and `plugin/@type` hold such strings; in layout XML, `block/@class` and
`argument[@xsi:type="object"]`.

Worked example: `Magento\Framework\UrlInterface` resolves to `Magento\Framework\Url` in `global` and to
`Magento\Backend\Model\UrlInterface` in `adminhtml` through
`<preference for="Magento\Framework\UrlInterface" type="Magento\Backend\Model\UrlInterface"/>` in
`app/code/Magento/Backend/etc/adminhtml/di.xml`; a class with a plugin resolves in turn to its generated
`\Interceptor` (https://developer.adobe.com/commerce/php/development/build/dependency-injection-file). The global
preference to `Magento\Framework\Url` is in `app/etc/di.xml`.

Classes map to files through Composer PSR-4 autoload and `registration.php`:
`composer dump-autoload --optimize` writes `vendor/composer/autoload_classmap.php`.

`git grep -P` patterns:

- `ObjectManager(Interface)?::getInstance\(\)` and `(objectManager|_objectManager)->(get|create)\(` (direct use).
- `xsi:type="object">[^<]+<` and `<virtualType name="[^"]+"` in `di.xml`.
- `[A-Za-z\\]+Factory\b` in constructor signatures (generated factories).

## Magic accessors

`Magento\Framework\DataObject` (`lib/internal/Magento/Framework/DataObject.php`, `implements \ArrayAccess`), parent of
`AbstractModel`, holds its state in `$_data`:

- `setData($key, $value)`, `setData(array)`, `addData(array)`, `unsetData($key)`, `getData($key)`.
- `__call`: `get*`, `set*`, `uns*`, `has*`, with the key from `_underscore()`, which applies
  `preg_replace('/([A-Z]|[0-9]+)/', "_$1", ...)` then lowercases: `setCustomerGroupId()` writes `customer_group_id`,
  and digits are separated (`setStreetLine1()` writes `street_line_1`). Same regular expression at the tags 2.0.0 and
  2.4-develop.
- `offsetSet()` (array access).

Extensible objects (`Magento\Framework\Api\AbstractExtensibleObject`, `AbstractExtensibleModel`) add
`setCustomAttribute($code, $value)` and `setCustomAttributes(array)` for EAV attributes, and
`getExtensionAttributes()->set<Name>()` for extension attributes declared in `etc/extension_attributes.xml`; the
extension attribute value is persisted by a plugin or an observer, not by the model.

`git grep -P` patterns:

- `->(setData|unsetData|addData)\(\s*['"][a-z0-9_]+['"]`
- `->(set|uns)[A-Z][A-Za-z0-9]*\(` (candidate magic setters; a match is magic when no class in the hierarchy and no
  generated interface declares the method).
- `->(setCustomAttribute|setCustomAttributes)\(` and `getExtensionAttributes\(\)\s*->\s*set[A-Z]`
- `->_data\[['"][a-z0-9_]+['"]\]\s*=`

## Events and observers

Declarations: `etc/events.xml` or `etc/<area>/events.xml`, `<event name="..."><observer name="..." instance="<class>"
disabled="true|false" shared="true|false"/>` (`lib/internal/Magento/Framework/Event/etc/events.xsd`). The observer
class implements `Magento\Framework\Event\ObserverInterface::execute()`.

Explicit dispatch: `$this->_eventManager->dispatch('<name>', [...])` or `$this->eventManager->dispatch(...)`.
Implicit dispatch: `Magento\Framework\Model\AbstractModel` dispatches `<_eventPrefix>_load_before`, `_load_after`,
`_save_before`, `_save_after`, `_save_commit_after`, `_delete_before`, `_delete_after`, and the generic
`model_load_before`, `model_save_commit_after` and so on. `Magento\Framework\App\Action\Plugin\EventDispatchPlugin`
dispatches `controller_action_predispatch`
(https://developer.adobe.com/commerce/php/development/components/events-and-observers/event-list); the variants
suffixed with the route name and the full action name follow the Magento 1 pattern (unverified).

Plugins also act as listeners on any public method: see Services and injection.

Resolved form: `n98-magerun2.phar dev:module:observer:list [<event>] [<area>] --format=json`. The core command
`events:list` belongs to the Adobe I/O Events integration and lists its subscriptions, not `events.xml` observers
(unverified).

`git grep -P` patterns: `->dispatch\(\s*['"][a-z0-9_]+['"]`, `_eventPrefix\s*=\s*['"][a-z0-9_]+['"]`.

## Data stored in the database

Whitelist: `store_website`, `store_group`, `store`, `eav_entity_type`, `eav_attribute`, `eav_attribute_set`,
`eav_attribute_group`, `eav_entity_attribute`, `catalog_eav_attribute`, `customer_eav_attribute`, `setup_module`
(module schema and data versions; marked deprecated in favour of declarative schema and patches).

Secrets: `core_config_data` (`scope`, `scope_id`, `path`, `value`) holds payment, carrier and integration
credentials, some encrypted with the key of `app/etc/env.php`. Read the `path` column only. `bin/magento config:show`
without a path prints every saved value and `bin/magento app:config:dump` writes values to `app/etc/config.php` and
`app/etc/env.php`: neither is a recovery tool.

## Version bounds

- 2.2: `var/generation` and `var/di` move to `generated/code` and `generated/metadata`.
  https://dshevtsov.github.io/devdocs/2.2/guides/v2.2/release-notes/backward-incompatible-changes/index.html (mirror
  of the archived 2.2 developer documentation)
- 2.2: `bin/magento dev:di:info` added.
  https://github.com/magento/magento2/blob/2.2.0/app/code/Magento/Developer/Console/Command/DiInfoCommand.php (absent
  at the tag 2.1.0)
- 2.2: `queue.xml` deprecated, replaced by `queue_consumer.xml`, `queue_topology.xml`, `queue_publisher.xml`.
  https://developer.adobe.com/commerce/php/development/components/message-queues/migration
- 2.3: declarative schema (`db_schema.xml`), installation and data scripts converted to data patches, queues migrated
  to Open Source, GraphQL API.
  https://github.com/magento/devdocs/blob/4fbdfa9ebb0aa84ad24133da10d309230c48ac28/guides/v2.3/release-notes/ReleaseNotes2.3.0OpenSource.md
