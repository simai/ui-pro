#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET. sf-view 1.49.0 to 1.49.4, sf-view-table 1.45.19, by real presses
// (View's view-another-list):
// 1. an action for all under a search: a host of 1.19.0 is not offered it and is
//    sent nothing, and is offered it again without the search; a host of 1.20.0
//    is offered the number found and is sent the search with it;
// 2. the same list read again, or given a new host object, keeps its marks;
// 3. another list under the view (another collection and host, slow to answer, the
//    same record numbers): the marks and the row's menu go, the old rows take no
//    press, the host is sent nothing;
// 4. the same with the question of «Удалить» open: it closes, its digest is not sent.
import {probe} from '../fixtures/probe-stand.mjs';

const body = ({version}) => `<main><sf-view id="v" aria-label="Страницы" collection="pages">
  <sf-view-table id="t" slot="content" aria-label="Страницы"></sf-view-table>
  <sf-pagination id="p" slot="pagination" page-size="10" actions="archive:В архив"></sf-pagination>
</sf-view></main>
<script>
(function(){
  window.asked=[];
  window.host=function(name,count,wait){
    var rows=[];for(var i=1;i<=count;i+=1)rows.push({id:'p'+i,revision:name,actions:['delete'],title:name+' '+i});
    return {version:'${version}',capabilities:['row-actions','bulk-under-filter'],
      raise:function(intent,p){
        if(intent!=='query.change'){
          window.asked.push({host:name,intent:intent,payload:JSON.parse(JSON.stringify(p||{}))});
          return Promise.resolve(intent==='record.mutate'&&!p.confirm?{answer:'refused',reason:'confirm_required',data:{confirm:{digest:'of-'+name,summary:'Удалится запись '+p.record_ids.join()}}}:{answer:'applied'})}
        var q=p.query,size=Number(q.per_page)||10,page=Number(q.page)||1,found=rows.filter(function(row){return !q.search||row.title.indexOf(q.search)>=0});
        var answer={answer:'applied',sequence:p.sequence,data:{columns:[{key:'title',label:'Название',role:'title'}],row_actions:[{id:'delete',label:'Удалить',icon:'delete',danger:true}],
          total:found.length,total_exact:true,records:JSON.parse(JSON.stringify(found.slice((page-1)*size,page*size))),
          echo:{filters:{},search:q.search||'',sort:[],page:page,per_page:size}}};
        return new Promise(function(done){setTimeout(function(){done(answer)},wait||0)})}}};
  customElements.whenDefined('sf-view').then(function(){document.getElementById('v').setHostPort(window.host('Страница',22))});
})();
</script>`;

const scenes = [];
for (const version of ['1.19.0', '1.20.0']) for (const width of [1440, 390]) scenes.push({width, theme: 'light', loads: 3, version, name: `host ${version}`});

await probe({ok: 'VIEW_ANOTHER_LIST_OK', body, scenes, steps: async ({page, scene, want, press}) => {
  const settle = (ms = 500) => page.waitForTimeout(ms);
  const row = (title) => page.locator('#t :is(tbody tr, li)[data-row-id]').filter({visible: true}).filter({has: page.getByText(title, {exact: true})}).first();
  const shown = async (title) => { await row(title).waitFor({timeout: 20000}); await settle(); };
  const mark = async (title) => { await press(row(title).locator(':is(td[data-key="select"], .sf-table-list-select) label')); await settle(300); };
  const marks = () => page.evaluate(() => document.getElementById('t').getSelectedRecordIds());
  const band = page.locator('#v > [slot="bulk"]');
  const forAll = band.locator('[data-sf-bulk="for-all"]');
  const offer = async () => (await forAll.isVisible() ? forAll.getAttribute('label') : null);
  const asked = () => page.evaluate(() => window.asked);
  const search = async (text) => {
    const input = page.locator('#t input[name="sf_table_search"]').filter({visible: true});
    if (await input.count()) await input.first().fill(text);
    else await page.evaluate((value) => document.getElementById('v').changeQuery({search: value}, 'search'), text);
    await settle(1200);
  };
  const another = (name, wait) => page.evaluate(([title, ms]) => {
    const view = document.getElementById('v');
    view.setAttribute('collection', title);
    view.setHostPort(window.host(title, 30, ms));
  }, [name, wait]);
  const menuButton = (title) => row(title).locator('[data-sf-row-menu], td[data-key="settings"] button, .sf-table-list-menu button').filter({visible: true});
  const items = page.locator('.sf-context-menu-item').filter({visible: true});
  const openMenu = async (title) => { await press(menuButton(title)); await settle(); want(await items.count() > 0, `${title}: the menu of the row is not open`); };
  await shown('Страница 1');
  await page.evaluate(() => document.fonts.ready);

  // 1. under a search: 2, 20, 21 and 22 of the 22.
  await mark('Страница 2');
  want(/22/u.test(await offer() ?? ''), 'without a search it is not offered for all 22', await offer());
  await search('Страница 2');
  await shown('Страница 2');
  if (!(await marks()).length) await mark('Страница 2');
  const reads = scene.version === '1.20.0';
  const under = await offer();
  want(reads ? /\(4\)/u.test(under ?? '') : under === null, 'under a search: not the number found, or offered to a host that does not read it', under);
  if (reads) {
    await page.evaluate(() => document.getElementById('p').setAction('archive'));
    await press(forAll.locator('label'));
    await settle(300);
    await press(band.locator('[data-sf-bulk="apply"] button'));
    await settle();
    const sent = await asked();
    want(sent.length === 1 && sent[0].intent === 'bulk.apply_under_filter' && sent[0].payload.search === 'Страница 2' && sent[0].payload.confirmed_total === 4, 'the search did not go with the number', sent);
  } else {
    const answer = await page.evaluate(() => document.getElementById('v').applyUnderFilter('archive', 4));
    want((await asked()).length === 0 && answer.reason === 'search-not-read', 'sent without the search', {sent: await asked(), answer});
  }
  await search('');
  await shown('Страница 1');
  if (!(await marks()).length) await mark('Страница 1');
  want(/22/u.test(await offer() ?? ''), 'the search cleared: not offered again', await offer());

  // 2. the same list.
  const kept = (await marks()).join();
  await page.evaluate(() => document.getElementById('v').refresh());
  await settle(600);
  const again = (await marks()).join();
  await page.evaluate(() => document.getElementById('v').setHostPort(window.host('Страница', 22)));
  await settle(600);
  want(again === kept || again === '', 'read again: other records are marked', {kept, again});
  want((await marks()).join() === again, 'a new host object for the same collection took the marks', await marks());

  // 3. another list, the menu of a row open.
  if (!(await marks()).length) await mark('Страница 1');
  await page.evaluate(() => { window.asked = []; });
  await openMenu('Страница 1');
  await another('Заказ', 1200);
  await settle(400);
  want(await items.count() === 0, 'the menu of the row before stays open', await items.count());
  want((await marks()).length === 0, 'the marks stay before the new list answers', await marks());
  want(await page.locator('#t :is(tbody, ul)[inert]').filter({visible: true}).count() > 0, 'the rows of the list before still take presses');
  const early = await page.evaluate(() => document.getElementById('v')._raise('record.mutate', {action_id: 'delete', record_ids: ['p1']}));
  want(early?.reason === 'list-loading', 'a row of the list before was asked about', early);
  await shown('Заказ 1');
  want((await marks()).length === 0, 'a record of the new list is marked', await marks());
  want(await page.locator('#t :is(tbody, ul)[inert]').count() === 0, 'the rows of the new list take no press');
  want((await asked()).length === 0, 'the new host was asked for something', await asked());

  // 4. the question of «Удалить» open.
  await openMenu('Заказ 1');
  await press(items.filter({hasText: 'Удалить'}));
  await settle(800);
  const question = page.getByText('Удалится запись p1', {exact: true}).filter({visible: true});
  want(await question.count() === 1, 'the question of «Удалить» is not asked');
  await another('Счёт', 600);
  await shown('Счёт 1');
  want(await question.count() === 0, 'the question about the list before stays open');
  want((await asked()).every((one) => one.host === 'Заказ' && !one.payload.confirm), 'the answer went to the new host', await asked());
  await mark('Счёт 1');
  want((await marks()).join() === 'p1', 'the new list is not marked as any', await marks());
}});
