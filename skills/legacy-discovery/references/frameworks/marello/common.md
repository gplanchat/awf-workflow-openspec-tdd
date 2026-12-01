# Marello, 5.0 and later

Applies to: Marello 5.0 and later (5.0.0 to 6.1.3 checked). Detected by: `marellocommerce/marello` in
`composer.lock`.
Extends: oro-platform.

Marello versions do not follow OroPlatform versions: Marello 5.0.0 requires `oro/platform` 5.1.*, and Marello 6.0.x
and 6.1.x require `oro/platform` 6.0.* (`composer.json` at each tag). The oro-platform level takes its group from the
version of `oro/platform` in the lock, so a Marello 6.1 project uses the oro-platform group 5.1 to 6.0 and its
per-enum `oro_enum_*` tables. Marello has no public developer documentation reachable at the date of this sheet; every
fact below comes from the source at the tags 5.0.0 and 6.1.3 of `marellocommerce/marello`.

## Entry points

Marello bundles live in `vendor/marellocommerce/marello/src/Marello/Bundle/` (namespace `Marello\Bundle\`) and use the
cumulative files of oro-platform: `routing.yml`, `api.yml`, `actions.yml`, `datagrids.yml`, `navigation.yml`,
`search.yml`, `system_configuration.yml`, `workflows.yml`, `processes.yml`.

| File | Declares |
|---|---|
| `OrderBundle/Resources/config/oro/workflows/order_b2c_workflow_1.yml`, `order_b2c_workflow_2.yml` | Order workflows; transitions write orders, allocations, invoices |
| `POSBundle/Resources/config/oro/workflows/order_pos.yml` | Point of sale order workflow |
| `Resources/config/mq_topics.yml` of `InventoryBundle`, `NotificationMessageBundle`, `ProductBundle`, `SalesBundle`, `WebhookBundle`, `WorkflowBundle` | Message queue topics |
| `InventoryBundle/Command/*CronCommand.php` | `oro:cron:marello:inventory:reallocate`, `oro:cron:marello:inventory:sell-by-date-recalculate` (`CronCommandScheduleDefinitionInterface`) |
| `InventoryBundle/Command/InventoryBalanceCommand.php` | `marello:inventory:balance` |
| `WorkflowBundle/Async/*` | Workflow transitions run from the message queue (`WorkflowTransitTopic`, `WorkflowTransitMassTopic`) |

Command names are set with `setName(self::NAME)` or `setName(self::COMMAND_NAME)` and a class constant; the
oro-platform `git grep -P` pattern on `setName(` finds the call, the constant holds the name:

```
git grep -P -n "const (COMMAND_)?NAME = '" --no-index vendor/marellocommerce/marello/src
```

The oro-platform commands give the resolved form; Marello adds no debug or dump command (checked: the `Command`
directories at 5.0.0 and 6.1.3 hold only the three commands above).

## Services and injection

As in oro-platform. Webhook events are services tagged `marello_webhook.event`, indexed by their static `getName()`.

## String identifiers to classes

- A webhook event name stored in `marello_webhook.event` resolves to the service tagged `marello_webhook.event` whose
  `getName()` returns it: `php bin/console debug:container --tag=marello_webhook.event --format=json`.
- A sales channel type stored in `marello_sales_sales_channel.channel_type` names the integration type of the channel.

## Magic accessors

As in oro-platform.

## Events and observers

- Outgoing webhooks: an enabled row of `marello_webhook` subscribes a callback URL to an event name; the topic
  `WebhookSyncTopic` and `WebhookSyncProcessor` send the call.
- Marello rules (`marello_rule.expression`) are evaluated by the bundles that reference them (unverified: which
  bundles, beyond the table, was not traced).

## Data stored in the database

Whitelist: `marello_rule` (`name`, `enabled`, `sort_order`, `stop_processing`, `expression`, `is_system`),
`marello_sales_channel_type`, `marello_sales_channel_group`, `marello_sales_sales_channel` (`code`, `channel_type`,
`active`, `integration_channel_id`).

Secrets: `marello_webhook` (holds `secret` and `callback_url`; read `name`, `event`, `enabled` only). Integration
credentials sit in `oro_integration_transport` (oro-platform).

## Version bounds

- 5.0.0: requires `oro/platform` 5.1.*. https://github.com/marellocommerce/marello/blob/5.0.0/composer.json
- 6.0.0 to 6.1.3: require `oro/platform` 6.0.*. https://github.com/marellocommerce/marello/blob/6.1.3/composer.json
- No Marello mechanism of this sheet changes between 5.0.0 and 6.1.3 (same workflows, topics and commands; 6.1.3 adds one
  `entity_config.yml`, in a single bundle). https://github.com/marellocommerce/marello/tree/5.0.0/src/Marello/Bundle
- No Marello release requires `oro/platform` 6.1 or 7.0 at the date of this sheet (latest tag 6.1.3 on Packagist).
  https://repo.packagist.org/p2/marellocommerce/marello.json
