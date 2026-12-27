# OAuth v2 examples

These unsigned fixtures check structure offline. They use the existing
[synthetic demo registration](../source.json) and contain no credentials.
Keep the snapshots and registration outside the component archive.

## Standard table

[The standard snapshot](payload.json) authorizes a paginated read and an
update in its example table. Use the matching [connector](connector.json)
and [manifest](current/component.json) in the [SDK exercise](../../../sdk/README.md#reproduce-the-offline-checks).

## Dedicated sources

[The additional v2 reservations](reserved.json) cover legacy dedicated services.
Each key reserves an exact service ID. A non-null value also reserves that
exact origin for both API and issuer checks. A null value marks an
instance-bound service. Keep the SDK, schema and these cases aligned when
adding a source. The [v1 exclusions](../reserved.json) still apply to both
versions. Existing v1 records retain their own checks.

For example, Bookmarks uses the dedicated host profile `raindrop`.
Reject `oauth.v2.raindrop` even with a different API origin, and reject
`https://api.raindrop.io` even with a different service ID.

## Native Trakt callback

[The disabled Trakt fixture](trakt.json) illustrates the reviewed native
`watchlist` read for a View. It uses a synthetic client and the demo
repository identity. A real Movies & TV installation requires its own
verified `movies` registration, reviewed client and signed service table.

For the native v2 service with ID `trakt`, require `callbackType` equal to
`appLink` and `callbackPath` equal to `/oauth/trakt`. The host fixes the
redirect to `https://aides.dev/oauth/trakt`. Sign-in stays unavailable until
the production registration and app association are verified. Never allow
a loopback listener, custom scheme or package-supplied redirect for this
adapter. The initiating client handles the return. Keep the full callback,
code and state out of logs.

All other profiles retain their loopback contract. An ordinary table or
retained v1 profile named `trakt` cannot opt into this app link.

Run these checks from the tools root. They perform no sign-in or service call.

~~~sh
node cli/index.mts oauth conformance/oauth/v2/trakt.json --json
node --test cli/test/oauth-trakt.test.mts cli/test/oauth-v2-schema.test.mts
~~~
