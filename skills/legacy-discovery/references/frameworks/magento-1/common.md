# Magento 1, CE 1.x and OpenMage LTS 19 to 21

Applies to: Magento CE 1.x (group `1`), OpenMage LTS 19.x and 20.x (group `19-20`), OpenMage LTS 21.x (group `21`).
Detected by: `openmage/magento-lts` in `composer.lock` (OpenMage version), otherwise the first `'major' => '<n>'` item
of `app/Mage.php` (CE, or OpenMage installed from an archive).
Extends: nothing.

The official Magento 1 documentation is offline. The facts below are checked in the source of the CE 1.9 release,
mirrored at https://github.com/OpenMage/magento-mirror/tree/magento-1.9 (an archive of the official releases, not
documentation), and in the OpenMage repository and documentation at https://github.com/OpenMage/magento-lts.

`app/Mage.php` holds the version as separate array items (`'major'`, `'minor'`, `'revision'`, `'patch'`) returned by
`Mage::getVersionInfo()`. A single capture group yields the major number only (`1`). On OpenMage,
`Mage::getVersionInfo()` is marked deprecated and returns 1.9.4.5 whatever the release (checked on the tag v19.5.3 and
on the main branch); the release number comes from `Mage::getOpenMageVersionInfo()` and `Mage::getOpenMageVersion()`
(https://github.com/OpenMage/magento-lts/blob/main/app/Mage.php). An OpenMage installed from an archive, without
`composer.lock`, therefore takes group `1`.

## Entry points

Front controllers at the root: `index.php` (storefront and admin), `api.php` (SOAP, XML-RPC and REST), `cron.php` and
`cron.sh` (cron), `get.php` (media), `install.php`. Shell scripts in `shell/*.php` extend `Mage_Shell_Abstract`
(`shell/abstract.php`), which loads `app/Mage.php` and calls `Mage::app()`.

Declarations, all in the merged configuration (every module `etc/config.xml`, plus `app/etc/*.xml`):

- Storefront routes: `frontend/routers/<route>/use` (`standard`) and `frontend/routers/<route>/args/{module,frontName}`.
  The standard router maps `<frontName>/<controller>/<action>` to the class `<Module>_<Controller>Controller` in the
  module `controllers/` directory and the method `<action>Action`
  (`Mage_Core_Controller_Varien_Router_Standard::getControllerClassName()`).
- Admin routes: `admin/routers/<route>/args` and, for modules that add controllers to the admin frontName,
  `admin/routers/adminhtml/args/modules/<name before="Mage_Adminhtml">`. The attributes `before` and `after` order the
  module list that the router scans for a controller.
- Controller rewrites: `global/rewrite/<id>/from` (a regular expression on the path) and `to`, and
  `global/rewrite/<module>/<controller>/<action>` read by `Router_Standard::rewrite()`.
- Cron jobs: `crontab/jobs/<job_code>/schedule/cron_expr` or `schedule/config_path`, and
  `crontab/jobs/<job_code>/run/model` in the form `group/model::method`
  (`Mage_Cron_Model_Observer::REGEX_RUN_MODEL`). Jobs under `default/crontab/jobs` come from `core_config_data`.
- Web services: `etc/api.xml` (SOAP and XML-RPC resources, methods and ACL), `etc/wsdl.xml` and `etc/wsi.xml`,
  `etc/api2.xml` (REST).
- Admin menu and ACL: `etc/adminhtml.xml`; system configuration fields: `etc/system.xml`.
- Layout: `frontend/layout/updates/<name>/file` and `adminhtml/layout/updates/<name>/file` point to files in
  `app/design/<area>/<package>/<theme>/layout/`; a layout handle is `<route>_<controller>_<action>`.

Resolved form. No command of the core lists these. Two tools give them:

- A project script declared in `.awf/recover.yaml` (`tools.magento-1.entry_points`) that bootstraps with
  `require 'app/Mage.php'; Mage::app('admin');` and prints the merged nodes with
  `Mage::getConfig()->getNode('<path>')->asNiceXml()` for `global`, `frontend`, `admin`, `adminhtml`, `crontab` and
  `default/crontab/jobs` only. It never prints `default`, `websites` or `stores` as a whole: those subtrees hold the
  values of `core_config_data` (see Data stored in the database). Output: XML.
- n98-magerun (third party, MIT, https://github.com/netz98/n98-magerun/blob/develop/readme.rst; the repository is
  marked sunset since 2026-07-02): `n98-magerun.phar sys:cron:list --format=json`, and
  `n98-magerun.phar config:dump <xpath>` restricted to the paths above. `--format` takes `csv`, `json`, `text` or `xml`.

`git grep -P` patterns for dispatch outside the configuration:

- `\$this->_forward\(\s*['"]` and `->_redirect\(\s*['"]` (controller to controller).
- `Mage::app\(\)->getFrontController\(\)->addRouter\(` and observers of `controller_front_init_routers` (custom routers).
- `RewriteRule` lines in `.htaccess` and nginx `location` blocks that bypass `index.php`.

## Services and injection

Magento 1 has no container. Objects come from static factories on `Mage`, which read the merged configuration:
`Mage::getModel()`, `Mage::getSingleton()` (registry key `_singleton/<alias>`), `Mage::getResourceModel()`,
`Mage::getResourceSingleton()`, `Mage::helper()` (registry key `_helper/<alias>`), `Mage::getBlockSingleton()`, and
`$layout->createBlock()`. Constructor arguments are an array passed through, without type wiring.

Class groups are declared in `global/models/<group>/class`, `global/blocks/<group>/class`,
`global/helpers/<group>/class`; a model group names its resource group in `global/models/<group>/resourceModel`.
Rewrites replace one class: `global/{models,blocks,helpers}/<group>/rewrite/<name>` holds the replacing class.

Module declarations: `app/etc/modules/*.xml` (`active`, `codePool`, `depends`). The include path is
`app/code/local`, then `app/code/community`, then `app/code/core`, then `lib` (`app/Mage.php`): a file under
`app/code/local/Mage/...` replaces the core class of the same name without any `<rewrite>` node.

Resolved form: the merged configuration from the project script (`global/models`, `global/blocks`,
`global/helpers`), or `n98-magerun.phar dev:module:rewrite:list --format=json` and
`n98-magerun.phar dev:module:list --format=json`. Shadowed classes: list files present under two code pools with the
same relative path (`app/code/local/` against `app/code/core/` and `app/code/community/`).

## String identifiers to classes

`Mage_Core_Model_Config::getGroupedClassName($groupType, $classId)` resolves `group/name`:

1. `global/<groupType>s/<group>/rewrite/<name>` when present (also under the node named by `deprecatedNode`).
2. Otherwise `global/<groupType>s/<group>/class` followed by `_<name>`, each word capitalized.
3. Otherwise `Mage_<group>_<groupType>_<name>`.

A helper alias without `/` takes `/data` (`helper('catalog')` is `catalog/data`). A resource model alias
`group/name` first maps `group` to its `resourceModel` group. A block or model string without `/` is a class name
used as is.

Worked example: `Mage::getModel('catalog/product')` reads `global/models/catalog/class` = `Mage_Catalog_Model`
(`app/code/core/Mage/Catalog/etc/config.xml`) and returns `Mage_Catalog_Model_Product`, unless a module declares
`global/models/catalog/rewrite/product`. `Mage::getResourceModel('catalog/product')` follows
`global/models/catalog/resourceModel` = `catalog_resource`, whose class is `Mage_Catalog_Model_Resource`, and returns
`Mage_Catalog_Model_Resource_Product`.

Resolved form: `n98-magerun.phar dev:class:lookup <block|model|helper> <alias>` for one alias; for a batch, the
project script calls `Mage::getConfig()->getModelClassName()`, `getBlockClassName()`, `getHelperClassName()` and
`getResourceModelClassName()` on each alias that `git grep -P` collects.

`git grep -P` patterns that collect aliases:

- `Mage::(getModel|getSingleton|getResourceModel|getResourceSingleton|helper|getBlockSingleton)\(\s*['"][a-z0-9_]+(/[a-z0-9_]+)?['"]`
- `->createBlock\(\s*['"][a-z0-9_]+/[a-z0-9_]+['"]` and `type="[a-z0-9_]+/[a-z0-9_]+"` in layout XML.
- `<model>[a-z0-9_]+/[a-z0-9_]+</model>`, `<source_model>`, `<backend_model>`, `<frontend_model>` in `system.xml`
  and `config.xml`.
- `getTable\(\s*['"][a-z0-9_]+/[a-z0-9_]+['"]` (table aliases, resolved by `global/models/<group>/entities/<name>/table`).

## Magic accessors

`Varien_Object` (`lib/Varien/Object.php`), parent of models, blocks, collections items and most data carriers, holds
its state in `$_data`:

- `setData($key, $value)`, `setData(array)`, `addData(array)`, `unsetData($key)`, `getData($key)`.
- `__call`: `get*`, `set*`, `uns*`, `has*`. The key is the method suffix through `_underscore()`, which applies
  `strtolower(preg_replace('/(.)([A-Z])/', "$1_$2", $name))`: `setCustomerGroupId()` writes `customer_group_id`;
  digits are not separated (`setStreetLine1()` writes `street_line1`).
- `__set` and `__get` (marked deprecated in the source) go through `_underscore()` and `setData()`.
- `ArrayAccess`: `offsetSet()` writes `$_data[$offset]` directly, without `setData()` and without the
  `_hasDataChanges` flag.

Models persist `$_data` through their resource model: a magic setter called from a helper, an observer or a
controller is a write to the column or EAV attribute of the same name.

`git grep -P` patterns:

- `->(setData|unsetData|addData)\(\s*['"][a-z0-9_]+['"]` (explicit keys).
- `->(set|uns)[A-Z][A-Za-z0-9]*\(` (candidate magic setters; a match is magic when no class in the hierarchy declares
  the method).
- `->_data\[['"][a-z0-9_]+['"]\]\s*=` and `\$[a-zA-Z_]+\[['"][a-z0-9_]+['"]\]\s*=[^=]` on objects (array access).

## Events and observers

Declarations: `<area>/events/<event_name>/observers/<observer_name>/{type,class,method}` where `<area>` is `global`,
`frontend` or `adminhtml` (`Mage_Core_Model_App::dispatchEvent()`). `class` is an alias or a class name. `type`
`model` or `object` instantiates with `Mage::getModel()`; `disabled` skips the observer; any other value, including
an empty one, uses `Mage::getSingleton()`. An observer with the same name in a later module replaces the earlier one in the
merged configuration, which is how `disabled` switches off a core observer (unverified).

Explicit dispatch: `Mage::dispatchEvent('<name>', array(...))`; event names are lowercased before lookup.
Implicit dispatch: `Mage_Core_Model_Abstract` dispatches `<_eventPrefix>_load_before`, `_load_after`,
`_save_before`, `_save_after`, `_save_commit_after`, `_delete_before`, `_delete_after`, `_delete_commit_after`,
and the generic `model_load_before`, `model_save_before`, `model_save_after`, `model_delete_before` and so on.
`Mage_Core_Controller_Varien_Action` dispatches `controller_action_predispatch`,
`controller_action_predispatch_<route>` and `controller_action_predispatch_<route>_<controller>_<action>`, and the
same three `postdispatch` events.

Resolved form: the project script prints `global/events`, `frontend/events` and `adminhtml/events`;
`n98-magerun.phar dev:module:observer:list [type] --format=json` lists them per area.

`git grep -P` patterns: `Mage::dispatchEvent\(\s*['"][a-z0-9_]+['"]`, `_eventPrefix\s*=\s*['"][a-z0-9_]+['"]`,
`_eventObject\s*=`.

## Data stored in the database

Table names take the prefix of `global/resources/db/table_prefix` in `app/etc/local.xml`.

Whitelist (structure the code depends on): `core_resource` (module setup versions: `code`, `version`,
`data_version`), `core_website`, `core_store_group`, `core_store`, `eav_entity_type`, `eav_attribute`,
`eav_attribute_set`, `eav_attribute_group`, `eav_entity_attribute`, `catalog_eav_attribute`,
`customer_eav_attribute`, `core_layout_update` and `core_layout_link` (layout updates stored from the admin).

Secrets: `core_config_data` (`scope`, `scope_id`, `path`, `value`) holds payment, carrier and API credentials, some
encrypted with the key of `app/etc/local.xml`. Read the `path` column only. `app/etc/local.xml` holds the database
credentials and the encryption key: no step reads it.

## Version bounds

- OpenMage 19.0: `Mage_Compiler` removed, so `includes/src` and `COMPILER_INCLUDE_PATH` no longer apply; modules
  `Mage_Backup`, `Mage_PageCache`, `Mage_Poll`, `Mage_Sendfriend`, `Mage_GoogleBase`, `Mage_Xmlconnect` removed from the
  core. https://github.com/OpenMage/magento-lts/blob/main/docs/content/developers/changelog/index.md
- OpenMage 19.5.0 and 20.1.0: bundled libraries, Zend Framework 1 included, move to Composer dependencies under
  `vendor/`. https://github.com/OpenMage/magento-lts/blob/main/docs/content/developers/changelog/index.md
- OpenMage 21.0: `Mysql4_` classes removed; "admin routing compatibility mode" removed.
  https://github.com/OpenMage/magento-lts/blob/main/docs/content/developers/changelog/index.md
