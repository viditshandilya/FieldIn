#!/bin/bash
P=$1; L=$2
AC=./node_modules/.bin/autocannon
TOKEN=$(curl -s -X POST localhost:$P/api/auth/login -H 'content-type: application/json' -d '{"identifier":"user50@load.test","password":"Passw0rd1"}' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).accessToken))")
[ -z "$TOKEN" ] && { echo "login failed"; exit 1; }
run() { N=$1; shift; OUT=$($AC -j "$@" 2>/dev/null)
  echo "$OUT" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log('$L | $N | rps '+Math.round(r.requests.average)+' | p50 '+r.latency.p50+'ms | p99 '+r.latency.p99+'ms | 2xx '+r['2xx']+' | non2xx '+r.non2xx+' | err '+r.errors+' | timeouts '+r.timeouts)})"; }
run "GET /venues"      -c 50 -d 6 localhost:$P/api/venues
run "GET /leaderboard" -c 50 -d 6 -H "authorization=Bearer $TOKEN" localhost:$P/api/leaderboard
run "GET /solo"        -c 50 -d 6 -H "authorization=Bearer $TOKEN" localhost:$P/api/solo
run "GET /users/me"    -c 50 -d 6 -H "authorization=Bearer $TOKEN" localhost:$P/api/users/me
run "POST /login"      -c 50 -d 6 -m POST -H 'content-type=application/json' -b '{"identifier":"user77@load.test","password":"Passw0rd1"}' localhost:$P/api/auth/login
