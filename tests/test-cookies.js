'use strict'

var http = require('http')
var request = require('../index')
var tape = require('tape')

var validUrl
var malformedUrl
var invalidUrl

var server = http.createServer(function (req, res) {
  if (req.url === '/valid') {
    res.setHeader('set-cookie', 'foo=bar')
  } else if (req.url === '/malformed') {
    res.setHeader('set-cookie', 'foo')
  } else if (req.url === '/invalid') {
    res.setHeader('set-cookie', 'foo=bar; Domain=foo.com')
  }
  res.end('okay')
})

tape('setup', function (t) {
  server.listen(0, function () {
    server.url = 'http://localhost:' + this.address().port
    validUrl = server.url + '/valid'
    malformedUrl = server.url + '/malformed'
    invalidUrl = server.url + '/invalid'
    t.end()
  })
})

tape('simple cookie creation', function (t) {
  var cookie = request.cookie('foo=bar')
  t.equals(cookie.key, 'foo')
  t.equals(cookie.value, 'bar')
  t.end()
})

tape('simple malformed cookie creation', function (t) {
  var cookie = request.cookie('foo')
  t.equals(cookie.key, '')
  t.equals(cookie.value, 'foo')
  t.end()
})

tape('after server sends a cookie', function (t) {
  var jar1 = request.jar()
  request({
    method: 'GET',
    url: validUrl,
    jar: jar1
  },
    function (error, response, body) {
      t.equal(error, null)
      t.equal(jar1.getCookieStringSync(validUrl), 'foo=bar')
      t.equal(body, 'okay')

      var cookies = jar1.getCookiesSync(validUrl)
      t.equal(cookies.length, 1)
      t.equal(cookies[0].key, 'foo')
      t.equal(cookies[0].value, 'bar')
      t.end()
    })
})

tape('after server sends a malformed cookie', function (t) {
  var jar = request.jar()
  request({
    method: 'GET',
    url: malformedUrl,
    jar: jar
  },
    function (error, response, body) {
      t.equal(error, null)
      t.equal(jar.getCookieStringSync(malformedUrl), 'foo')
      t.equal(body, 'okay')

      var cookies = jar.getCookiesSync(malformedUrl)
      t.equal(cookies.length, 1)
      t.equal(cookies[0].key, '')
      t.equal(cookies[0].value, 'foo')
      t.end()
    })
})

tape('after server sends a cookie for a different domain', function (t) {
  var jar2 = request.jar()
  request({
    method: 'GET',
    url: invalidUrl,
    jar: jar2
  },
    function (error, response, body) {
      t.equal(error, null)
      t.equal(jar2.getCookieStringSync(validUrl), '')
      t.deepEqual(jar2.getCookiesSync(validUrl), [])
      t.equal(body, 'okay')
      t.end()
    })
})

tape('make sure setCookie works', function (t) {
  var jar3 = request.jar()
  var err = null
  try {
    jar3.setCookieSync(request.cookie('foo=bar'), validUrl)
  } catch (e) {
    err = e
  }
  t.equal(err, null)
  var cookies = jar3.getCookiesSync(validUrl)
  t.equal(cookies.length, 1)
  t.equal(cookies[0].key, 'foo')
  t.equal(cookies[0].value, 'bar')
  t.end()
})

tape('custom store', function (t) {
  var Store = function () {}
  var store = new Store()
  var jar = request.jar(store)
  t.equals(store, jar.store)
  t.end()
})

function runRedirectTest (t, options, expected) {
  var s = http.createServer(function (req, res) {
    if (req.url === '/target') {
      return res.end(req.headers.cookie || '(nothing)')
    }
    var headers = { location: '/target' }
    if (req.url === '/logout') {
      headers['set-cookie'] = 'session=; Path=/; Max-Age=0'
    }
    res.writeHead(302, headers)
    res.end()
  })

  s.listen(0, function () {
    var url = 'http://localhost:' + this.address().port
    var jar = request.jar()
    jar.setCookieSync(options.cookie, url + options.path)

    request({
      url: url + options.path,
      headers: options.headers,
      jar: jar
    }, function (err, res, body) {
      t.equal(err, null)
      t.equal(body, expected)
      s.close(t.end)
    })
  })
}

tape('redirect does not send a jar cookie deleted by the redirect response', function (t) {
  runRedirectTest(t, { path: '/logout', cookie: 'session=foo; Path=/' }, '(nothing)')
})

tape('redirect does not send a jar cookie of a different path', function (t) {
  runRedirectTest(t, { path: '/admin', cookie: 'admin=foo; Path=/admin' }, '(nothing)')
})

tape('redirect retains only the cookie header set by the user', function (t) {
  runRedirectTest(t, {
    path: '/logout',
    cookie: 'session=foo; Path=/',
    headers: { Cookie: 'manual=bar' }
  }, 'manual=bar')
})

tape('redirect still sends the matching jar cookies', function (t) {
  runRedirectTest(t, {
    path: '/other',
    cookie: 'session=foo; Path=/',
    headers: { Cookie: 'manual=bar' }
  }, 'manual=bar; session=foo')
})

tape('cleanup', function (t) {
  server.close(function () {
    t.end()
  })
})
