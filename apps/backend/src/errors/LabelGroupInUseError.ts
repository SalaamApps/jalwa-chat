import AppError from './AppError.ts'

class LabelGroupInUseError extends AppError {
  override readonly status = 409

  constructor() {
    super(
      'label_group_in_use',
      'This group holds labels, or a workspace groups its room list by it. Move or delete them first, or archive it.',
    )
  }
}

export default LabelGroupInUseError
