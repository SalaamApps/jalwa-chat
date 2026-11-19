import AppError from './AppError.ts'

class LabelInUseError extends AppError {
  override readonly status = 409

  constructor() {
    super(
      'label_in_use',
      'This label is on people, rooms or pending invites, or fills a room. Take it off them first, or archive it.',
    )
  }
}

export default LabelInUseError
