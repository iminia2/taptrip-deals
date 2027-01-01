import test from 'node:test';import assert from 'node:assert';import {relevant, parseList, won} from './products.mjs';
const gm = {name: '광명·시흥', intl: false, exp: ['광명동굴']};
test('다른 나라의 비슷한 이름은 뺀다', () => { assert(!relevant('[황산2일]케이블 광명정 투어', gm, [])); assert(!relevant('[광저우] 체험 티켓 (광명광장점)', gm, [])); assert(relevant('광명동굴 입장권', gm, [])); });
test('출발지로만 나온 상품은 뺀다', () => assert(!relevant('[서울출발] 경주 버스투어', {name: '서울', intl: false, exp: []}, ['경주'])));
test('가격과 목록을 읽는다', () => { assert.equal(won('세금포함 116,756원/박'), 116756); const l = parseList(JSON.stringify({widget: {children: [{onClickAction: {payload: {target: {url: 'https://experiences.myrealtrip.com/products/1'}}}, children: [{type: 'Image', src: 'https://a/b.jpg'}, {type: 'Text', value: '100원 더하기 투어'}, {type: 'Text', value: '⭐ 4.7 (1,728)'}, {type: 'Text', value: '2,600원~'}]}]}})); assert.deepEqual([l[0].p, l[0].r, l[0].n], [2600, 4.7, 1728]); });
