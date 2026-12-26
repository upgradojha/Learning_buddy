import os, sys, urllib.request, urllib.error, json, http.cookiejar

url = sys.argv[1]
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

client = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
try:
    client.open(url + '/api/me', timeout=60)
except urllib.error.HTTPError as err:
    if err.code not in (401, 403):
        raise
else:
    raise SystemExit("Expected HTTP 401 or 403 for unauthenticated access.")
auth = os.environ["IDENTITY_TOKEN"]
def request(path, payload=None):
    req = urllib.request.Request(url + '/api/' + path, headers={
        'Authorization': 'Bearer ' + auth, 'X-Phraseway': '1', 'Content-Type': 'application/json'
    }, data=json.dumps(payload).encode() if payload else None)
    with client.open(req, timeout=90) as response:
        return json.load(response)
me = request('me')
if not me['videos']:
    raise SystemExit('No videos indexed.')
hits = request('search', dict(q='a little bit', video='', channel='', folder='', topic='', accent='', related=False, strict=False))
if not hits or not all(x['e'] > x['s'] for x in hits):
    raise SystemExit('Search verification failed.')
if request('me')['owner'] != me['owner']:
    raise SystemExit('Session persistence failed.')
print(f"Private access verified. {len(me['videos'])} videos, {len(hits)} timestamped matches and a persistent session.")
