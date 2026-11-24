// Reads the newest sign-in code emailed to EMAIL from Mailpit. Throws while it hasn't arrived, so a retry tries again
const response = http.get('http://localhost:8025/api/v1/search?query=' + encodeURIComponent('to:' + EMAIL) + '&limit=1')
const message = json(response.body).messages[0]
const code = message && message.Snippet.match(/\d{6}/)
if (!code) throw new Error('No sign-in code for ' + EMAIL + ' yet')
output.signInCode = code[0]
