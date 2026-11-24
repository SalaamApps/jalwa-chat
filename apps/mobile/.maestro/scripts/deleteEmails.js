// Deletes every email to EMAIL in Mailpit, so the next code read is the one this flow asked for
http.request('http://localhost:8025/api/v1/search?query=' + encodeURIComponent('to:' + EMAIL), { method: 'DELETE' })
