const assert=require('node:assert/strict');
const {searchDailyPlans}=require('../js/napi-domain.js');
const plans=[
 {date:'2026-11-05',tasks:[{id:'one',customerName:'Végh Zoltán',address:'Budapest, Násfa utca 3',jobs:[{name:'Kertkarbantartás'}]},{id:'other',customerName:'Más ügyfél',address:'Más hely'}]},
 {date:'2026-12-08',tasks:[{id:'two',customerName:'Végh Zoltán',address:'Budapest, Násfa utca 3'},{id:'three',customerName:'Cím alapján',address:'Násfa utca 5'}]},
 {date:'2026-12-09',deleted:true,tasks:[{customerName:'Végh Zoltán'}]},
 {date:'2026-12-10',tasks:[],workItems:[{customerName:'Végh Zoltán'}]}
];
const before=JSON.stringify(plans);
assert.deepEqual(searchDailyPlans(plans,' VÉGH  ' ).map(group=>group.date),['2026-12-08','2026-11-05']);
assert.equal(searchDailyPlans(plans,'nasfa utca').flatMap(group=>group.tasks).length,3);
assert.equal(searchDailyPlans(plans,'VEGH BUDAPEST').flatMap(group=>group.tasks).length,2);
assert.equal(searchDailyPlans(plans,'nem létezik').length,0);
assert.equal(searchDailyPlans(plans,'v').length,0);
assert.equal(searchDailyPlans(plans,'').length,0);
assert.equal(JSON.stringify(plans),before,'A keresés nem írhatja át a terveket.');
console.log('Napi keresés: név, cím, ékezetek, több nap, rendezés, üres találat és változatlan adatok: OK');
