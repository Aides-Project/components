function main(input, sdk) {
  const count = sdk.operations.read('station',{}).data.count
  const sum = Number(sdk.storage.query('total',{}).sum)
  if (!Number.isSafeInteger(count) || !Number.isSafeInteger(sum)) throw new Error('Invalid count')
  return {difference: count-sum}
}
