'use strict'

// Tests for the phase in which protocolVersion `auto` is still negotiating the
// protocol, i.e. before the underlying HTTP/1 or HTTP/2 request exists.

var net = require('net')
var tape = require('tape')
var destroyable = require('server-destroy')
var server = require('./server')
var request = require('../index')

function createStalledServer (t, callback) {
  // accepts connections but never answers the TLS handshake
  const sockets = []
  const server = net.createServer(function (socket) {
    socket.on('error', function () {})
    sockets.push(socket)
  })
  server.listen(0, function () {
    callback('https://localhost:' + this.address().port, function () {
      sockets.forEach(function (socket) { socket.destroy() })
      server.close(t.end)
    })
  })
}

tape('should timeout when the TLS handshake stalls', function (t) {
  createStalledServer(t, function (url, done) {
    const req = request({
      url: url,
      timeout: 100,
      strictSSL: false,
      protocolVersion: 'auto'
    }, function (err) {
      clearTimeout(guard)
      t.ok(err)
      t.equal(err.code, 'ESOCKETTIMEDOUT')
      done()
    })
    const guard = setTimeout(function () {
      t.fail('request did not time out')
      req.abort()
      done()
    }, 2000)
  })
})

tape('should not send a request aborted before the protocol negotiation', function (t) {
  const abortServer = server.createHttp2Server()
  let received = false
  destroyable(abortServer)

  abortServer.on('/', function (req, res) {
    received = true
    res.end()
  })

  abortServer.listen(0, function () {
    const req = request({
      url: abortServer.url,
      method: 'POST',
      body: 'foo',
      strictSSL: false,
      protocolVersion: 'auto'
    })
    req.on('error', function (err) { t.fail(err) })
    req.on('socket', function (socket) {
      t.equal(socket.connecting, true)
      req.abort()
      t.equal(socket.destroyed, true)

      setTimeout(function () {
        t.equal(received, false)
        abortServer.destroy(t.end)
      }, 200)
    })
  })
})
