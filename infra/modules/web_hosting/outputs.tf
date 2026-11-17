output "bucket_name" {
  value       = aws_s3_bucket.site.bucket
  description = "Name of the private site bucket (build assets are synced here)."
}

output "distribution_id" {
  value       = aws_cloudfront_distribution.site.id
  description = "CloudFront distribution id (used for cache invalidations)."
}

output "distribution_arn" {
  value       = aws_cloudfront_distribution.site.arn
  description = "CloudFront distribution ARN."
}

output "domain_name" {
  value       = aws_cloudfront_distribution.site.domain_name
  description = "The *.cloudfront.net domain of the distribution."
}

output "url" {
  value       = "https://${aws_cloudfront_distribution.site.domain_name}"
  description = "The site URL. Use as the Cognito callback/logout URL and the API CORS origin."
}
