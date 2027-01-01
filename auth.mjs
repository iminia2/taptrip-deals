// 저장된 키 없이 로그인: GitHub가 이 저장소에만 주는 신분증을 Claude API 임시 출입증으로 바꿉니다.
export function keyless(env = process.env, call = fetch, clock = Date.now) {
  let token = '', until = 0;
  return async () => {
    if (token && clock() < until) return { authorization: `Bearer ${token}` };
    const g = await call(`${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent('https://api.anthropic.com')}`, { headers: { authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
    if (!g.ok) throw new Error(`GitHub 신분증 ${g.status}`);
    const r = await call('https://api.anthropic.com/v1/oauth/token', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: (await g.json()).value,
        federation_rule_id: env.ANTHROPIC_FEDERATION_RULE_ID, organization_id: env.ANTHROPIC_ORGANIZATION_ID,
        service_account_id: env.ANTHROPIC_SERVICE_ACCOUNT_ID, workspace_id: env.ANTHROPIC_WORKSPACE_ID }) });
    if (!r.ok) throw new Error(`로그인 ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const t = await r.json(); token = t.access_token; until = clock() + (t.expires_in || 600) * 500;   // 절반이 지나면 새로 받기
    return { authorization: `Bearer ${token}` };
  };
}
