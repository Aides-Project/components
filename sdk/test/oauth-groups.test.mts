import assert from 'node:assert/strict'
import {test} from 'node:test'
import {parseOAuthSnapshot} from '../testing/index.mts'
import {hostIssue} from '../testing/host.mts'
import {oauthConnectorIssue,serviceID,serviceIDV2,serviceOrigin,serviceOriginV2} from '../testing/oauth.mts'
import legacy from '../../conformance/oauth/payload.json' with {type:'json'}
import current from '../../conformance/oauth/v2/payload.json' with {type:'json'}
import view from '../../conformance/oauth/connector.json' with {type:'json'}
import table from '../../conformance/oauth/v2/connector.json' with {type:'json'}

const groups=('wikipedia wikidata met asana trello jira confluence miro feishu lark discord telegram blogger mastodon '+
  'polar googlehealth stripe shopify hubspot xero ga4 searchconsole sentry anilist nextcloud caldav carddav').split(' ')
const paired=[...groups,'googlecalendar','googletasks','googledocs','googlesheets','googleslides']
const protectedIDs=[...paired,...paired.map(id=>id+'agent'),'youtube','googlebookslibrary','outlookcalendar','mstodo','onenote']
const versions=[
  [legacy,view,'oauth.',serviceID,serviceOrigin],
  [current,table,'oauth.v2.',serviceIDV2,serviceOriginV2]
] as const

for(const [payload,connector,prefix,validID,validOrigin] of versions) {
  const parse=(override:object)=>parseOAuthSnapshot(JSON.stringify({...payload,profiles:[{...payload.profiles[0],...override}]}))
  test(prefix+' rejects grouped identities independently of the origin or active registration',()=>{
    for(const id of protectedIDs) {
      assert.equal(validID(id),false,id)
      const descriptor={id,entry:id,declaration:id,callbackPath:'/oauth/'+id}
      assert.throws(()=>parse({...descriptor,status:'withdrawn'}),{code:'oauth',field:'payload/profiles/0/id'})
      const operations=connector.operations.map(op=>({...op,connection:id,
        execution:{...op.execution,profile:{id:prefix+id}}}))
      const connections=[{id,origin:payload.profiles[0].origin}]
      assert.equal(oauthConnectorIssue({...connector,connections,operations},id),'operations')
      assert.equal(hostIssue(operations[0]),'execution/profile')
    }
    for(const id of ['jira-review','jiraagentagent','youtubeagent','onedrive-review'])
      parse({id,entry:id,declaration:id,callbackPath:'/oauth/'+id})
  })

  test(prefix+' protects issuer and API independently, with exact hosts and tenant domains',()=>{
    const reserved=('app.asana.com api.atlassian.com api.miro.com open.feishu.cn open.larksuite.com '+
      'www.polaraccesslink.com api.xero.com identity.xero.com login.xero.com mcp.hubspot.com '+
      'api.trello.com api.stripe.com sentry.io discord.com api.telegram.org '+
      'myshopify.com shop.myshopify.com a.b.myshopify.com analyticsdata.googleapis.com graph.microsoft.com').split(' ')
    for(const host of reserved) {
      const origin='https://'+host
      assert.equal(validOrigin(origin),false,host)
      for(const field of ['origin','issuer'])
        assert.throws(()=>parse({[field]:origin}),{code:'oauth',field:'payload/profiles/0/'+field})
      const connections=[{id:'demo',origin}]
      assert.equal(oauthConnectorIssue({...connector,connections},'demo'),'connections/0/origin')
      assert.equal(validOrigin(origin+'.example.org'),true)
    }
    for(const host of ['example.api.miro.com','othermyshopify.com','example.discord.com'])
      parse({origin:'https://'+host,tokenURL:payload.profiles[0].issuer+'/token'})
  })
}

test('Previous table-only exclusions remain available in retained v1 records',()=>{
  for(const [id,origin] of [['zotero','https://api.zotero.org'],['reader','https://readwise.io']]) {
    assert(serviceID(id) && serviceOrigin(origin))
    assert(!serviceIDV2(id) && !serviceOriginV2(origin))
  }
})
