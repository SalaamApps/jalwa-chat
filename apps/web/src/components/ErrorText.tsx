type Props = {
  error: string | null
}

const ErrorText = ({ error }: Props) =>
  error ? (
    <p className='text-red-700' role='alert'>
      {error}
    </p>
  ) : null

export default ErrorText
