export function integrationSummary(readers){
 const result={errors:[]},labels={meta:'Meta/WhatsApp',google:'Google Agenda',google_ads:'Google Ads'};
 for(const key of Object.keys(labels)){try{result[key]=readers[key]();}catch(error){result[key]=null;result.errors.push(`${labels[key]}: ${error.message}`);}}
 return result;
}
