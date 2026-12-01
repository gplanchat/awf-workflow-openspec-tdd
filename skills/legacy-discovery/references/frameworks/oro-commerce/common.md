# OroCommerce, 5.0 and later

Applies to: 5.0 and later. Detected by: `oro/commerce` in `composer.lock`.
Extends: oro-platform.

`oro/commerce` requires `oro/customer-portal` of the same branch, which holds the storefront application
(`FrontendBundle`, `CustomerBundle`, `CommerceMenuBundle`). This sheet covers both packages. The cumulative files, the
commands and the tables of oro-platform apply unchanged.

## Entry points

| File | Declares | Entry point or write |
|---|---|---|
| Routes with the option `frontend: true`, set on the route or on the import in `routing*.yml` (`routing_action.yml`, `routing_workflow.yml`, `routing_api.yml` of FrontendBundle) | Storefront routes | HTTP entry points of the storefront |
| `Resources/config/oro/api_frontend.yml` | Storefront API resources, request type `frontend` | Generic API routes with the entity alias as discriminator |
| `Resources/config/oro/website_search.yml` | Storefront search index mapping | Indexed fields; the indexer writes the storefront index |
| `Resources/views/layouts/<theme>/theme.yml` | A storefront theme and its parent | Which layout updates apply |
| `Resources/views/layouts/<theme>/<route_name>/*.yml`, `imports/`, `page_template/` | Layout updates per route | The blocks and data providers rendered for a route |
| `Resources/views/layouts/<theme>/config/{assets,jsmodules,page_templates}.yml` | Theme assets, JS modules, page templates | Front-end code and templates per route |
| `CheckoutBundle/Resources/config/oro/workflows/b2b_flow_checkout*` and other checkout workflows | Checkout steps and transitions | Each transition is an entry point that writes the checkout, then the order |

Commands that give these in resolved form (read only):

- `php bin/console debug:router --format=json` (Symfony): storefront routes are the ones whose options contain
  `frontend: true`.
- `php bin/console oro:api:dump --request-type=frontend` lists storefront API resources. The request type `frontend`
  is declared in https://github.com/oroinc/customer-portal/blob/7.0.0/src/Oro/Bundle/FrontendBundle/Resources/config/oro/app.yml
  The API command documentation does not name this value (unverified there).
- `php bin/console oro:api:config:dump '<class>' --request-type=frontend` prints one storefront resource.
- `php bin/console oro:debug:layout` lists block types and data providers; `--type=<block>` and `--provider=<name>`
  detail one. Output is text only (`--format` registers `txt` alone).
- `php bin/console oro:layout:config:dump-reference` prints the reference structure of `theme.yml`.

No command lists the storefront themes or the layout updates of a route: `git grep -P` reads them.

```
git grep -P -n -B4 'frontend:\s*true' -- ':(glob)**/routing*.yml'  # storefront route imports and routes
git grep -P -n -B3 'frontend:\s*true' -- ':(glob)**/datagrids.yml'  # grids also served on the storefront
git ls-files ':(glob)**/Resources/views/layouts/*/theme.yml' ':(glob)templates/layouts/*/theme.yml'
git ls-files ':(glob)**/Resources/views/layouts/*/*/*.yml'                               # layout updates, the directory is the route name
```

## Services and injection

As in oro-platform. Payment and shipping methods are services reached through integration channels; the rules that
enable them for a cart live in the database (see below).

## String identifiers to classes

| String | Resolves through | Tool |
|---|---|---|
| Storefront URL (`/about`, `/product/some-slug`) | Slug table `oro_redirect_slug` (`url`, `route_name`, `route_parameters`) | The table; `debug:router` for the route name |
| Route name in a layout directory (`oro_product_frontend_product_view`) | `Resources/views/layouts/<theme>/<route_name>/` | `git ls-files` |
| Layout block type alias, data provider alias | Services tagged `layout.block_type`, `layout.data_provider` | `oro:debug:layout` |
| Web catalog node | `oro_web_catalog_variant` (`type`, `system_page_route`) | The table |
| Price rule, product assignment rule, shipping or payment rule expression | `oro_price_rule.rule`, `oro_price_list.product_assignment_rule`, `oro_rule.expression` | The tables |

Worked example: a CMS page URL such as `/about` has no route of its own. `oro_redirect_slug` maps each slug to a route
name; for pages it is `oro_cms_frontend_page_view`, and `debug:router` gives its controller
(`Oro\Bundle\CMSBundle\Controller\Frontend\PageController`). Layout updates for the page sit in
`Resources/views/layouts/<theme>/oro_cms_frontend_page_view/`. Which slug leads to which page is a row value: discovery
reads column names only (D6), so a slug-to-page mapping needs a live database and is otherwise an open point.

## Magic accessors

As in oro-platform. Product attributes are extended fields of `Product` grouped by attribute families
(`oro_attribute_family`); `oro:entity-config:debug 'Oro\Bundle\ProductBundle\Entity\Product'` lists them, and the
magic accessors of the platform group apply.

## Events and observers

- Storefront index events carry the entity alias: `oro_website_search.event.index_entity.<alias>` (for example
  `oro_website_search.event.index_entity.product`); also `oro_website_search.event.restrict_index_entity`,
  `oro_website_search.event.collect_context`. `git grep -P -n 'oro_website_search\.event\.'`.
- Checkout transitions are workflow transitions; the transition triggers and actions of the checkout workflows are
  the observers of a checkout.

## Data stored in the database

Whitelist (structure and configuration; column names only):

- Rules: `oro_rule`, `oro_ship_method_configs_rule`, `oro_ship_method_config`, `oro_ship_method_type_config`,
  `oro_shipping_rule_destination`, `oro_payment_mtds_cfgs_rl`, `oro_payment_method_config`, `oro_price_rule`,
  `oro_price_list` (rule columns only).
- Storefront structure: `oro_web_catalog`, `oro_web_catalog_content_node`, `oro_web_catalog_variant`,
  `oro_redirect_slug` (`url`, `route_name`, `route_parameters`), `oro_cms_content_widget` (widget type), `oro_website`.

Not whitelisted: page and block content (`oro_cms_page`, `oro_cms_content_block`, `oro_cms_text_content_variant`).

Secrets: the credentials of payment and shipping integrations sit in `oro_integration_transport` (oro-platform).

## Version bounds

- 6.0: storefront grids, theme configuration and `oro:debug:storefront-routes`; see the group sheets.
  https://github.com/oroinc/platform/blob/6.0.0/CHANGELOG.md (section 6.0.0, DataGridBundle)
