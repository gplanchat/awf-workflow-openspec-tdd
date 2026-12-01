# OroCRM, 5.0 and later

Applies to: 5.0 and later. Detected by: `oro/crm` in `composer.lock`.
Extends: oro-platform.

The CRM bundles live under `Oro\Bundle\` in `vendor/oro/crm/src/Oro/Bundle/` (`AccountBundle`, `ActivityContactBundle`,
`AnalyticsBundle`, `CaseBundle`, `ChannelBundle`, `ContactBundle`, `ContactUsBundle`, `SalesBundle`, `ReportCRMBundle`).
The same bundles and the same cumulative files exist at the 5.0.0 and 7.0.0 tags. A project with both `oro/crm` and
`oro/commerce` has two product levels above oro-platform.

## Entry points

| File | Declares | Entry point or write |
|---|---|---|
| `Resources/config/oro/channels.yml` | `channel_types` (customer identity class, lifetime value field) and `entity_data` (entities enabled per channel, their menu items) | Which entities and menus a channel turns on |
| `SalesBundle/Resources/config/oro/workflows.yml` and its imports `workflows/b2b_flow_lead.yml`, `workflows/opportunity_flow.yml` | Lead and opportunity workflows | Transitions write leads, opportunities, customers |
| `ContactUsBundle/Resources/config/oro/workflows.yml` | Contact request workflow | Transitions write contact requests |
| `processes.yml` of `AnalyticsBundle`, `CaseBundle`, `SalesBundle` | Processes on entity events | See Events |
| `api.yml`, `api_plain.yml`, `search.yml`, `entity_hidden_fields.yml` (ContactBundle) | API resources, search mapping, hidden fields | As in oro-platform |

Cron commands of the CRM: `oro:cron:analytic:calculate` (AnalyticsBundle), `oro:cron:lifetime-average:aggregate`
(ChannelBundle). Other commands: `oro:activity-contact:recalculate`, `oro:b2b:lifetime:recalculate`. They implement the
cron interface of the oro-platform group.

The oro-platform commands give the resolved form; the CRM adds none. Channels have no dump command: read
`channels.yml` with `git grep -P` and the table `orocrm_channel`.

```
git grep -P -n -A3 'channel_types:|entity_data:' -- ':(glob)**/Resources/config/oro/channels.yml'
```

## Services and injection

As in oro-platform.

## String identifiers to classes

- A channel type name (`b2b`) resolves to its `customer_identity` class in `channels.yml`
  (`Oro\Bundle\SalesBundle\Entity\B2bCustomer` for `b2b`); a stored channel names its type in
  `orocrm_channel.channel_type`.

## Magic accessors

As in oro-platform. `Account`, `Contact`, `Lead`, `Opportunity` are extendable entities.

## Events and observers

As in oro-platform: the CRM processes listen to entity events of `CaseBundle`, `SalesBundle` and `AnalyticsBundle`
entities; once loaded, they are rows of `oro_process_definition` and `oro_process_trigger`.

## Data stored in the database

Whitelist: `orocrm_channel` (`name`, `status`, `channel_type`, `data`, `customer_identity`), `orocrm_channel_entity_name`.

Secrets: none beyond oro-platform. A channel tied to an integration (`data_source_id`) keeps its credentials in
`oro_integration_transport`.

## Version bounds

- 5.0 and later: no change in the mechanisms of this sheet between the 5.0.0 and 7.0.0 tags of `oroinc/crm` (same
  bundles, cumulative files and commands). https://github.com/oroinc/crm/tree/5.0.0/src/Oro/Bundle and
  https://github.com/oroinc/crm/tree/7.0.0/src/Oro/Bundle
- `channels.yml` format: https://doc.oroinc.com/5.0/bundles/crm/ChannelBundle/ and
  https://doc.oroinc.com/7.0/bundles/crm/ChannelBundle/
