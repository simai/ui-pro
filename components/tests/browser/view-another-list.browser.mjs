#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// sf-view 1.49.0 to 1.49.4, sf-view-table 1.45.19, by real presses
// (View's view-another-list):
// 1. an action for all under a search: a host of 1.19.0 is not offered it and is
//    sent nothing, and is offered it again without the search; a host of 1.20.0
//    is offered the number found and is sent the search with it;
// 2. the same list read again, or given a new host object, keeps its marks;
// 3. another list under the view (another collection and host, slow to answer, the
//    same record numbers): the marks and the row's menu go, the old rows take no
//    press, the host is sent nothing;
// 4. the same with the question of «Удалить» open: it closes, its digest is not sent.
// Then, on lists of their own (View's scenes 5 and 6):
// 5. the new list refuses the filter carried over: the person takes it off by the
//    field's window, or with the keyboard by «Очистить» or the field's cross; the
//    list comes with one more read, and the focus is not on the page: after the
//    two it stands on «Фильтр»;
// 6. a row's menu while the new list loads: a press on the old row opens none; one
//    opened by a script goes with the first answer, and its action is not sent.
import {probe} from '../fixtures/probe-stand.mjs';

const marked = ({version}) => `<main><sf-view id="v" aria-label="Страницы" collection="pages">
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

const turned = () => `<main><sf-view id="v" aria-label="Заявки" collection="first">
  <sf-view-table id="t" slot="content" aria-label="Заявки"></sf-view-table>
</sf-view></main>
<script>
(function(){
  window.asked=[];window.reads=[];
  window.list=function(name,wait){
    var rows=[1,2,3].map(function(i){return {id:'p'+i,revision:name,actions:['delete'],title:name+' '+i,path:'/p'+i}});
    return {version:'1.19.0',capabilities:['row-actions'],
      raise:function(intent,p){p=JSON.parse(JSON.stringify(p||{}));
        if(intent!=='query.change'){window.asked.push({list:name,intent:intent,payload:p});return Promise.resolve({answer:'applied'})}
        var filters=(p.query||{}).filters||{};window.reads.push({list:name,filters:filters});
        var answer=name==='Заказ'&&filters.title?{answer:'refused',reason:'filter_field_invalid',message:'Поле «Название» недоступно в фильтре',sequence:p.sequence}
          :{answer:'applied',sequence:p.sequence,data:{columns:[{key:'title',label:'Название',role:'title'},{key:'path',label:'Путь'}],row_actions:[{id:'delete',label:'Удалить',icon:'delete',danger:true}],
            records:rows,total:3,total_exact:true,echo:{filters:filters,search:'',sort:[],page:1,per_page:20}}};
        return new Promise(function(done){setTimeout(function(){done(answer)},wait)})}}};
  window.turn=function(wait){var view=document.getElementById('v');view.setAttribute('collection','second');view.setHostPort(window.list('Заказ',wait))};
  Promise.all(['sf-view','sf-view-table'].map(function(name){return customElements.whenDefined(name)})).then(function(){
    document.getElementById('t').setFilterFields([{key:'title',label:'Название',filter:{control:'text'}}]);
    document.getElementById('v').setHostPort(window.list('Страница',0))});
})();
</script>`;
const body = (scene) => (scene.turn ? turned(scene) : marked(scene));

const scenes = [];
for (const version of ['1.19.0', '1.20.0']) for (const width of [1440, 390]) scenes.push({width, theme: 'light', loads: 3, version, name: `host ${version}`});

for (const turn of [{turn: 'filter', by: 'window', name: 'a refused filter, by its window'}, {turn: 'filter', by: 'clear', name: 'a refused filter, by «Очистить»'}, {turn: 'filter', by: 'cross', name: 'a refused filter, by the cross of its field'}, {turn: 'menu', name: 'a row menu during the load'}]) {
  for (const width of [1440, 390]) scenes.push({width, theme: 'light', loads: 3, ...turn});
}

async function turns({page, scene, phone, want, press}) {
  const settle = (ms = 500) => page.waitForTimeout(ms);
  const row = (title) => page.locator('#t :is(tbody tr, li)[data-row-id]').filter({visible: true}).filter({has: page.getByText(title, {exact: true})}).first();
  const asked = () => page.evaluate(() => window.asked);
  await row('Страница 1').waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await settle();
  if (scene.turn === 'filter') {
    const box = page.locator(phone ? '[data-sf-drawer-panel]:visible' : '.sf-table-context-menu:visible').first();
    const button = (name) => box.getByRole('button', {name});
    const tag = page.locator('#t .sf-tag:visible');
    const open = async (what) => { await press(what); await box.waitFor({state: 'visible'}); await settle(); };
    // The filter as a person sets it: the field, then its value.
    await open(page.locator('#t .sf-table-toolbar').getByRole('button', {name: /Фильтр/u}));
    if (!await box.locator('sf-checkbox input').first().isChecked()) await press(box.locator('sf-checkbox label'));
    await press(button(/^Применить/u));
    await settle();
    await open(tag);
    await box.locator('input[type="text"], input:not([type])').first().fill('Страница');
    await settle();
    await press(button(/^Применить/u));
    await settle();
    await page.evaluate(() => window.turn(300));
    await page.waitForFunction(() => document.getElementById('v').getAttribute('data-state') === 'error');
    await settle();
    want(await row('Страница 1').count() === 0, 'an old row stands under the refusal');
    want(await tag.count() === 1, 'the field of the refused filter is gone', await tag.count());
    if (scene.by === 'window') { await open(tag); await press(button('Сбросить')); }
    else {
      // The cross of a tag is an sf-button-close since sf-tag 1.3.5.
      const gone = scene.by === 'cross' ? tag.locator('sf-button-close button')
        : page.locator('#t').getByRole('button', {name: 'Очистить', exact: true}).filter({visible: true});
      await gone.focus();
      await page.keyboard.press('Enter');
    }
    await row('Заказ 1').waitFor();
    await settle(800);
    const reads = await page.evaluate(() => window.reads.filter((one) => one.list === 'Заказ'));
    want(reads.length === 2 && !reads.at(-1).filters.title, 'not one more read, without the filter', reads);
    want(await page.locator('#t :is(tbody, ul)[inert]').count() === 0, 'the new list takes no press');
    if (scene.by === 'window') want(await page.evaluate(() => document.activeElement !== document.body), 'the focus fell to the page');
    else {
      const on = await page.evaluate(() => { const at = document.activeElement; return at.closest('.sf-table-toolbar') ? (at.getAttribute('aria-label') || at.textContent).trim() : at.localName; });
      want(/Фильтр/u.test(on), 'the focus is not on «Фильтр»', on);
    }
    want((await asked()).length === 0, 'more than reads was sent', await asked());
    return;
  }
  const button = row('Страница 1').locator('[data-sf-row-menu], td[data-key="settings"] button, .sf-table-list-menu button').filter({visible: true}).first();
  const items = page.locator('.sf-context-menu-item').filter({visible: true});
  const place = await button.boundingBox();
  await page.evaluate(() => window.turn(2500));
  await settle();
  want(await page.locator('#v').getAttribute('data-state') === 'loading' && await row('Страница 1').count() === 1, 'the old rows do not stand while the new list loads');
  const [x, y] = [place.x + place.width / 2, place.y + place.height / 2];
  if (phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  await settle();
  want(await items.count() === 0, 'a press on an old row opens a menu', await items.count());
  await button.evaluate((node) => node.click());
  await settle(400);
  want(await items.count() > 0, 'the script did not open the menu of the old row, so the next check says nothing');
  await row('Заказ 1').waitFor();
  await settle();
  want(await items.count() === 0, 'the menu stays over the new list', await items.count());
  const remove = items.filter({hasText: 'Удалить'});
  if (await remove.count()) { await press(remove); await settle(); }
  want((await asked()).length === 0, 'something was sent for the old row', await asked());
}

await probe({ok: 'VIEW_ANOTHER_LIST_OK', body, scenes, steps: async (stand) => {
  const {page, scene, want, press} = stand;
  if (scene.turn) return turns(stand);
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
    // sf-button hands its data attributes to the button it draws, so the mark is on that one.
    await press(band.locator('button[data-sf-bulk="apply"]'));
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
