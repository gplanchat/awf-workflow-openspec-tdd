# OroPlatform, 5.0 and later

Applies to: 5.0 and later. Detected by: `oro/platform` in `composer.lock`.
Extends: symfony.

The group of this level comes from the version of `oro/platform` itself, never from the version of the product above
it. This sheet describes only what OroPlatform adds to Symfony.

## Entry points

OroPlatform declares most of its composition in cumulative YAML files: a file of the same name under
`Resources/config/oro/` in every bundle is merged into one configuration. From 5.1, an application without bundles
places the same content in `config/oro/<name>/*.yml` (see the group sheets). The globs below also match test fixtures
under `Tests/`; exclude them.

| File | Declares | Entry point or write |
|---|---|---|
| `Resources/config/oro/bundles.yml` | Bundles registered by `OroKernel`, with `priority` and `exclusions` | Which bundles, hence which other files, are loaded |
| `Resources/config/oro/routing.yml` | Routes of the bundle, loaded by the `oro_auto` route loader | HTTP routes; they appear in `debug:router` |
| `Resources/config/oro/api.yml` | Entities exposed by the JSON:API back-office API, their fields, actions and filters | One generic route per action (`oro_rest_api_list`, `oro_rest_api_item`), the entity alias as discriminator |
| `Resources/config/oro/actions.yml` | Operations, action groups, conditions | Buttons and the routes `oro_action_operation_execute` (`/operation/execute/{operationName}`) and `oro_action_widget_form` (`/form/{operationName}`); actions write entities |
| `Resources/config/oro/workflows.yml`, plus files it imports (`Resources/config/oro/workflows/**/*.yml`) | Workflows: steps, transitions, transition triggers (entity event or cron), attributes | Transitions through `oro_api_workflow_start` and `oro_api_workflow_transit` (`/api/rest/{version}/workflow/transit/{workflowItemId}/{transitionName}`) and through widgets; transition actions write entities |
| `Resources/config/oro/processes.yml` | Processes: definitions (actions) and triggers on entity create, update, delete, or on a cron expression | See Events and observers |
| `Resources/config/oro/datagrids.yml` | Back-office grids: source query, columns, filters, mass actions, inline editing | Grid name as discriminator of the generic grid routes; mass actions and inline editing write |
| `Resources/config/oro/navigation.yml` | Menus, menu items (route names), page titles | Reachable routes from the menus |
| `Resources/config/oro/search.yml` | Back-office search index mapping | Indexed fields; the indexer writes the search index |
| `Resources/config/oro/entity.yml` | Entity aliases, exclusions, virtual fields and relations | String identifiers, see below |
| `Resources/config/oro/entity_config.yml` | Scopes and attributes of entity configuration | Keys stored in `oro_entity_config*` |
| `Resources/config/oro/entity_extend.yml` | Extend entity options | Extended fields |
| `Resources/config/oro/system_configuration.yml` | System configuration fields (`<bundle_alias>.<name>`), groups and tree | Keys stored in `oro_config_value` |
| `Resources/config/oro/features.yml` | Features and the routes, workflows, operations, processes, API resources, cron jobs and MQ topics each one switches | Entry points disabled when the feature is off |
| `Resources/config/oro/acls.yml`, `permissions.yml` | ACL resources and permissions | Access checks on entry points |
| `Resources/config/mq_topics.yml` (convention) | Message queue topic services | The tag `oro_message_queue.topic`, not the file name, registers a topic |
| `Command/**/*.php` in the `oro:cron` namespace | Cron commands with a crontab expression | Scheduled entry points |
| `Migrations/Schema/**`, `Migrations/Data/ORM/**`, `Migrations/Data/Demo/ORM/**` | Schema migrations and data fixtures | Writes at install and update; a fixture often seeds configuration |

Commands that give these in resolved form. Each reads only; the commands of the last paragraph write.

- `php bin/console debug:router --format=json` (Symfony) includes the routes loaded from every `Resources/config/oro/routing.yml`.
- `php bin/console oro:api:dump` lists API resources (text, one entity per line); `--sub-resources` adds sub-resources;
  `--request-type` selects `rest`, `json_api`, `batch` (default `rest` and `json_api`).
- `php bin/console oro:api:config:dump '<class>' --action=<action>` prints the merged `api.yml` configuration of one entity (YAML).
- `php bin/console oro:api:debug [<action>] [<group>]` lists API actions and their processors (tables).
- `php bin/console oro:debug:operation [<name>]` lists operations (`--action-group` lists action groups instead);
  `oro:debug:action` and `oro:debug:condition` list action and condition types.
- `php bin/console oro:debug:workflow:definitions [<workflow-name>]` lists loaded workflows (table), or prints one as
  YAML. It reads `oro_workflow_definition` and needs a database.
- `php bin/console list oro:cron --format=json` (Symfony) lists the cron commands; `oro_cron_schedule` holds their
  loaded schedules.
- `php bin/console debug:container --tag=oro_message_queue.topic --format=json` and
  `--tag=oro_message_queue.client.message_processor --format=json` (Symfony) list topics and processors. A processor
  takes its topics from the tag attribute `topicName` or from `getSubscribedTopics()`; the second form needs `git grep -P`.
- `php bin/console oro:migration:load --dry-run` and `oro:migration:data:load --dry-run` list the migrations and
  fixtures not yet applied (`--bundles`, `--exclude` filter; `--fixtures-type=main|demo` for fixtures).
- `php bin/console oro:theme:list` lists back-office themes (`Resources/public/themes/<name>/settings.yml`).

No command dumps datagrids, `navigation.yml`, `search.yml` or `processes.yml` in merged form (checked: no such command
in the 5.0.0 to 7.0.0 trees of `oroinc/platform`). MessageQueueBundle has no list command. These are read with `git grep -P`.

Commands that write the database, not used during discovery: `oro:workflow:definitions:load` (no `--dry-run`),
`oro:process:configuration:load`, `oro:cron:definitions:load` (deletes all loaded schedules first),
`oro:migration:load` and `oro:migration:data:load` without `--dry-run`, `oro:entity-config:debug` with `--set` or
`--remove`, `oro:config:update`.

`git grep -P` patterns for dispatch the commands do not resolve (append `':(exclude,glob)**/Tests/**'` to skip fixtures):

```
git grep -P -n '^ {4}[a-z0-9_-]+:\s*$' -- ':(glob)**/Resources/config/oro/datagrids.yml' ':(glob)**/Resources/config/oro/actions.yml' ':(glob)**/Resources/config/oro/workflows.yml' ':(glob)**/Resources/config/oro/processes.yml' ':(glob)**/Resources/config/oro/workflows/**/*.yml' ':(glob)config/oro/**/*.yml'  # grid, operation, workflow, process names
git grep -P -n 'getSubscribedTopics|topicName:'                                               # MQ processor topics
git grep -P -n "'oro:cron:[a-z0-9:-]+'"                                                       # cron command names
git grep -P -n 'implements.*(CronCommandInterface|CronCommandScheduleDefinitionInterface)'
git grep -P -n 'cron:|entity_class:|event:' -- ':(glob)**/workflows*.yml' ':(glob)**/workflows/**/*.yml'  # transition triggers
git grep -P -n 'event:\s*(create|update|delete)|cron:' -- ':(glob)**/processes.yml'  # process triggers
```

## Services and injection

Symfony mechanisms apply. OroPlatform adds:

- `OroKernel` collects every `Resources/config/oro/bundles.yml`, applies `exclusions`, sorts by `priority`, then by name.
  `php bin/console debug:container --parameter=kernel.bundles --format=json` gives the result.
- `Resources/config/oro/app.yml` of each bundle is loaded as application configuration; `config/config.yml` of the
  project overrides it.
- Cumulative configuration is merged by `CumulativeConfigLoader` and cached; the merged result exists only in the cache
  and through the dump commands above.
- Tags that make a service an entry point: `oro_message_queue.topic`, `oro_message_queue.client.message_processor`,
  `oro_featuretogle.voter` (spelled so in the code), and from 6.1 `oro_operation_service`,
  `oro_action_group_service` and `oro_workflow.transition_service`, whose services implement an operation, an action
  group or a transition in PHP instead of YAML actions.

## String identifiers to classes

| String | Resolves through | Tool |
|---|---|---|
| Entity alias (`users`), plural alias, API resource type | `EntityAliasResolver`, `entity.yml` | `oro:entity-alias:debug` (text table: class, alias, plural alias), `oro:api:dump` |
| Entity class in configuration | `oro_entity_config.class_name` | `oro:entity-config:debug '<class>'` |
| `Extend\Entity\*` (custom entity created from the UI), `Extend\Entity\EV_*` (enum class before 6.1) | Classes generated under `var/cache/<env>/oro_entities/Extend/Entity/` | The cache directory, `oro_entity_config` |
| Operation, action group, workflow, process, datagrid, feature name | The top-level key in the cumulative file | The dump commands above, `git grep -P` |
| MQ topic name | `getName()` of the class tagged `oro_message_queue.topic` | `debug:container --tag=oro_message_queue.topic` |
| System configuration key `<alias>.<name>` | `system_configuration.yml`, default in `DependencyInjection/Configuration.php` (`SettingsBuilder::append`) | `git grep -P` |
| Cron command name `oro:cron:*` | Console command class | `list oro:cron` |

Worked example: `GET /api/users/1` matches the generic route `oro_rest_api_item` (`{entity}/{id}`); `debug:router` stops
there. `oro:entity-alias:debug` maps the plural alias `users` to `Oro\Bundle\UserBundle\Entity\User`, and
`oro:api:config:dump 'Oro\Bundle\UserBundle\Entity\User' --action=get` gives the fields and processors involved.

## Magic accessors

- Extended entities: the fields added by migrations or from the UI have no PHP property in the source. How they are
  accessed changes in 5.1 (see the group sheets).
- `oro:entity-config:debug '<class>' [<field>]` lists the configuration of a class or field, `--list` lists the
  configurable classes, `--scope` and `--attr` narrow it. Fields with `extend.owner = Custom` were added from the UI.
- Entity configuration annotations and attributes: `git grep -P -n '(@|#\[)Config(Field)?\('` matches both forms.
- Workflow and operation actions write entity properties by property path in YAML (`$.data.status`, `$entity.owner`):
  `git grep -P -n '\$[.a-zA-Z_]+' -- ':(glob)**/workflows*.yml' ':(glob)**/actions*.yml' ':(glob)**/processes*.yml'`.
- `ConfigManager::set('<key>', ...)` writes system configuration, often from a data fixture:
  `git grep -P -n -e "[cC]onfigManager\)?->set\('[a-z_]+\.[a-z_]+'"`.

## Events and observers

- Symfony and Doctrine listeners: see the symfony sheet. `php bin/console oro:platform:optional-listeners` lists the
  Doctrine listeners that can be disabled.
- Process triggers fire on entity create, update and delete, or on a cron expression. They are declared in
  `processes.yml` and stored, once loaded, in `oro_process_definition` and `oro_process_trigger`. With a data source
  (D6), the names in these tables give what is loaded; without one, the YAML is the only source and what is loaded
  becomes an open point.
- Workflow transition triggers (entity event or cron) are stored in `oro_workflow_trans_trigger`; cron triggers also
  create rows in `oro_cron_schedule`.
- Grid events carry the grid name: `oro_datagrid.datagrid.build.before.<grid>`, `oro_datagrid.datagrid.build.after.<grid>`,
  `oro_datagrid.orm_datasource.result.before.<grid>`, `oro_datagrid.orm_datasource.result.after.<grid>`.
  `git grep -P -n 'oro_datagrid\.(datagrid\.build|orm_datasource\.result)\.[a-z]+\.'`.
- Other Oro event families to search: `git grep -P -n "event: *'?oro_(workflow|operation|action_group|entity_config|entity_extend|config|search)\."`.

## Data stored in the database

Whitelist (structure and configuration; column names only):

- Entity configuration: `oro_entity_config` (`class_name`, `mode`, `data`), `oro_entity_config_field` (`entity_id`,
  `field_name`, `type`, `mode`, `data`), `oro_entity_config_index_value`, `oro_entity_config_log`,
  `oro_entity_config_log_diff`.
- Attribute families: `oro_attribute_family`, `oro_attribute_group`, `oro_attribute_group_rel`.
- Workflows and processes: `oro_workflow_definition`, `oro_workflow_step`, `oro_workflow_trans_trigger`,
  `oro_workflow_restriction`, `oro_workflow_entity_acl`, `oro_process_definition`, `oro_process_trigger`.
- Cron: `oro_cron_schedule` (`command`, `args`, `definition`).
- Menus changed from the UI: `oro_navigation_menu_upd`.
- Applied migrations and fixtures: `oro_migrations`, `oro_migrations_data`.
- System configuration scopes: `oro_config` (`entity`, `record_id`).

Secrets (excluded): `oro_config_value` (read `section` and `name` only, never the value columns),
`oro_integration_transport`, `oro_email_origin` (IMAP and OAuth tokens), `rememberme_token`.

## Version bounds

- 5.1: `CronCommandInterface` removed, replaced by `CronCommandScheduleDefinitionInterface` and
  `CronCommandActivationInterface`; extended entities use magic `__get`, `__set`, `__call` instead of generated
  classes. https://github.com/oroinc/platform/blob/7.0.0/CHANGELOG.md (section 5.1.0, "Migration of Extended
  Entities" and "CronBundle")
- 5.1: bundle-less structure (`config/oro/<name>/`). https://doc.oroinc.com/5.1/backend/architecture/bundle-less-structure/
  (the 5.0 page does not exist: https://doc.oroinc.com/5.0/backend/architecture/bundle-less-structure/ returns 404)
- 5.1: `oro:feature-toggle:config:debug` added.
  https://github.com/oroinc/platform/blob/5.1.0/src/Oro/Bundle/FeatureToggleBundle/Command/ConfigDebugCommand.php
- 6.0: `oro:api:dump` gains `--accessible`, `--action`, `--upsert`; 6.1 adds `--validate`. No group split.
  https://github.com/oroinc/platform/blob/6.0.0/src/Oro/Bundle/ApiBundle/Command/DumpCommand.php
- 6.0: entity configuration moves from `@Config` annotations to `#[Config]` attributes; the `git grep -P` pattern above covers
  both. No group split. https://github.com/oroinc/platform/blob/6.0.0/src/Oro/Bundle/UserBundle/Entity/User.php
- 6.1: all enums stored in `oro_enum_option`; entity enum values move to `serialized_data`.
  https://github.com/oroinc/platform/blob/7.0.0/CHANGELOG.md (section 6.1.0, "The structure of DB storage")
- 6.1: tags `oro_operation_service`, `oro_action_group_service`, `oro_workflow.transition_service` added. No group
  split. https://github.com/oroinc/platform/blob/7.0.0/CHANGELOG.md (section 6.1.0, "ActionBundle", "WorkflowBundle")
- 6.1: WsseAuthenticationBundle removed, with the `oro_user_api` table.
  https://github.com/oroinc/platform/blob/7.0.0/CHANGELOG.md (section 6.1.0, "WsseAuthenticationBundle")
- 7.0: commands declare their name with `#[AsCommand]` instead of `$defaultName`; the `git grep -P` pattern above covers both.
  No group split. https://github.com/oroinc/platform/blob/7.0.0/src/Oro/Bundle/CronBundle/Command/CronDefinitionsLoadCommand.php
