import { tools, type ToolName } from './studio.ts'

export function makeRequest(
  origin: string,
  name: ToolName,
  input: Record<string, unknown>,
  mcp: boolean,
) {
  const tool = tools[name]
  const params = new URLSearchParams()
  if (name === 'audience_ratings') {
    for (const key of ['source', 'season', 'offset'])
      if (input[key] !== undefined) params.set(key, String(input[key]))
  }
  const suffix =
    name === 'find_titles'
      ? '?q=' + encodeURIComponent(String(input.q))
      : tool.method === 'GET'
        ? encodeURIComponent(String(input.id)) + (params.size ? '?' + params : '')
        : ''
  const url = origin + (mcp ? '/mcp' : tool.path + suffix)
  const method = mcp ? 'POST' : tool.method
  const headers: Record<string, string> = {}
  if (mcp) headers.Accept = 'application/json, text/event-stream'
  if (method === 'POST') headers['Content-Type'] = 'application/json'
  const payload = mcp
    ? { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }
    : input
  const body = method === 'POST' ? JSON.stringify(payload) : undefined
  return { url, method, headers, body, paid: tool.paid }
}
function shell(s: string) {
  return "'" + s.replaceAll("'", "'\"'\"'") + "'"
}
// Only the executable request may receive a key. Examples and exported code never do.
export function snippet(lang: string, req: ReturnType<typeof makeRequest>) {
  const { url, method, headers, paid, body } = req
  const headerList = Object.entries(headers)
  if (lang === 'cURL')
    return [
      'curl -sS ' + shell(url),
      ...headerList.map(([key, value]) => '-H ' + shell(key + ': ' + value)),
      ...(paid ? ['-H "Authorization: Bearer $WATCHPEAK_KEY"'] : []),
      ...(body ? ['--data-raw ' + shell(body)] : []),
    ].join(' ' + String.fromCharCode(92) + '\n  ')
  if (lang === 'Python')
    return [
      ...(paid ? ['import os'] : []),
      'import requests',
      '',
      'response = requests.' + method.toLowerCase() + '(',
      '    ' + JSON.stringify(url) + ',',
      ...(paid || headerList.length
        ? [
            '    headers={',
            ...headerList.map(([k, v]) => '        "' + k + '": "' + v + '",'),
            ...(paid ? ['        "Authorization": "Bearer " + os.environ["WATCHPEAK_KEY"],'] : []),
            '    },',
          ]
        : []),
      ...(body ? ['    data=' + JSON.stringify(body) + ','] : []),
      '    timeout=15,',
      ')',
      'response.raise_for_status()',
      'print(response.json())',
    ].join('\n')
  return [
    'const response = await fetch(' + JSON.stringify(url) + ', {',
    '  method: "' + method + '",',
    ...(paid || headerList.length
      ? [
          '  headers: {',
          ...headerList.map(([k, v]) => '    "' + k + '": "' + v + '",'),
          ...(paid ? ['    Authorization: "Bearer " + process.env.WATCHPEAK_KEY,'] : []),
          '  },',
        ]
      : []),
    ...(body ? ['  body: JSON.stringify(' + body + '),'] : []),
    '})',
    'if (!response.ok) throw Error(String(response.status))',
    'console.log(await response.json())',
  ].join('\n')
}

export function assistantConfig(origin: string, client: string, studio: boolean) {
  if (client === 'Codex')
    return [
      '[mcp_servers.watchpeak]',
      'url = ' + JSON.stringify(origin + '/mcp'),
      ...(studio ? ['bearer_token_env_var = "WATCHPEAK_KEY"'] : []),
    ].join('\n')
  return JSON.stringify(
    {
      mcpServers: {
        watchpeak: {
          type: 'http',
          url: origin + '/mcp',
          ...(studio ? { headers: { Authorization: 'Bearer ${WATCHPEAK_KEY}' } } : {}),
        },
      },
    },
    null,
    2,
  )
}
