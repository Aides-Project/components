// Synthetic contract fixture. Run only from a trusted tools checkout.
import {appleOperation} from '../../sdk/testing/apple.mts'

export const connector={
  resources:[{id:'apple',type:'resource'}],
  operations:[appleOperation('apple.dictionary',{
    id:'lookup',name:'Look up a term',availability:['view'],
    input:{type:'object',additionalProperties:false,required:['text'],
      properties:{
        text:{type:'string',minLength:1,maxLength:256},
        offset:{type:'integer',minimum:0,maximum:255}
      }},
    output:{type:'object',additionalProperties:false,required:['source','term','found','definition','truncated'],
      properties:{
        source:{type:'string',enum:['system']},
        term:{type:'string',maxLength:256},
        found:{type:'boolean'},
        definition:{type:'string',maxLength:8192},
        truncated:{type:'boolean'}
      }}
  })]
}
const meta=import.meta
if('main' in meta && meta.main) console.log(JSON.stringify(connector,null,2))
