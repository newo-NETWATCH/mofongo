output "function_name" {
  description = "Name of the matcher Lambda."
  value       = aws_lambda_function.matcher.function_name
}

output "function_arn" {
  description = "ARN of the matcher Lambda."
  value       = aws_lambda_function.matcher.arn
}

output "role_arn" {
  description = "ARN of the Lambda's execution role."
  value       = aws_iam_role.matcher.arn
}

output "role_name" {
  description = "Name of the Lambda's execution role."
  value       = aws_iam_role.matcher.name
}

output "log_group_name" {
  description = "CloudWatch log group of the Lambda."
  value       = aws_cloudwatch_log_group.matcher.name
}

output "failed_queue_name" {
  description = "Name of the failure queue (<prefix>-matcher-failed). Alarm on ApproximateNumberOfMessagesVisible above 0."
  value       = aws_sqs_queue.failed.name
}

output "failed_queue_arn" {
  description = "ARN of the failure queue."
  value       = aws_sqs_queue.failed.arn
}

output "flush_queue_url" {
  description = "URL of the alert-flush queue (data-model 6.6). The API sends FLUSH_QUEUE_URL here; the matcher consumes it."
  value       = aws_sqs_queue.flush.id
}

output "flush_queue_arn" {
  description = "ARN of the alert-flush queue. The API role is granted sqs:SendMessage on it."
  value       = aws_sqs_queue.flush.arn
}

output "flush_dlq_arn" {
  description = "ARN of the alert-flush dead-letter queue. Alarm on ApproximateNumberOfMessagesVisible above 0."
  value       = aws_sqs_queue.flush_dlq.arn
}

output "event_source_mapping_ids" {
  description = "UUIDs of the event source mappings, by source."
  value = {
    items   = aws_lambda_event_source_mapping.items.uuid
    reports = aws_lambda_event_source_mapping.reports.uuid
    flush   = aws_lambda_event_source_mapping.flush.uuid
  }
}

output "source_code_hash" {
  description = "Hash of the deployed zip. Useful when checking for deploy drift."
  value       = data.archive_file.matcher.output_base64sha256
}
