import AppError from './AppError.ts'

// Not a 401, which the app takes to mean the session has ended
class WrongPasscodeError extends AppError {
  constructor() {
    super('wrong_passcode', 'That passcode is wrong.')
  }
}

export default WrongPasscodeError
