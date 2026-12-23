// Synthetic contract fixture. Run only from a trusted tools checkout.
import {appleOperation} from '../../sdk/testing/apple.mts'

export const connector={
  resources:[{id:'apple',type:'resource'}],
  operations:[appleOperation('apple.dictionary',{
    id:'lookup',name:'Look up a term',availability:['view'],
    input:{type:'object',additionalProperties:false,required:['term'],
      properties:{term:{type:'string',minLength:1,maxLength:64}}},
    output:{type:'object',additionalProperties:false,required:['definition'],
      properties:{definition:{type:'string'}}}
  })]
}
if(import.meta.main) console.log(JSON.stringify(connector,null,2))
