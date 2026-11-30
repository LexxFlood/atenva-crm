export const defaultScoreWeights=Object.freeze({phone:10,name:5,email:5,company:10,segment:5,location:5,need:20,budget:15,timeframe:15,decision_role:10});
export function normalizeScoreWeights(value){
 const fields=Object.keys(defaultScoreWeights),fail=message=>Object.assign(new Error(message),{statusCode:400});
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(field=>!fields.includes(field)))throw fail('Informe os pesos dos campos de qualificação.');
 const weights=Object.fromEntries(fields.map(field=>[field,0]));
 for(const [field,weight] of Object.entries(value)){if(typeof weight!=='number'||!Number.isFinite(weight)||weight<0||weight>100)throw fail('Use pesos entre 0 e 100 nos critérios de qualificação.');weights[field]=weight;}
 return weights;
}
