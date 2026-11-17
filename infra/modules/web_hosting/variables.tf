variable "name_prefix" {
  type        = string
  description = "Prefix for resource names, e.g. mofongo-dev."
}

variable "bucket_name" {
  type        = string
  default     = null
  description = "Override the site bucket name. Defaults to <name_prefix>-web."
}

variable "price_class" {
  type        = string
  default     = "PriceClass_100"
  description = "CloudFront price class. PriceClass_100 = North America + Europe (cheapest)."
}

variable "connect_src_origins" {
  type        = list(string)
  description = "Origins the SPA may call, added to the CSP connect-src (API, Cognito, S3)."
  default = [
    "https://*.execute-api.us-east-2.amazonaws.com",
    "https://cognito-idp.us-east-2.amazonaws.com",
    "https://*.auth.us-east-2.amazoncognito.com",
    "https://*.s3.us-east-2.amazonaws.com",
    "https://*.s3.amazonaws.com",
  ]
}

variable "img_src_origins" {
  type        = list(string)
  description = "Origins for images, added to the CSP img-src (the photos bucket, presigned GETs)."
  default = [
    "https://*.s3.us-east-2.amazonaws.com",
    "https://*.s3.amazonaws.com",
  ]
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags applied to the bucket and distribution."
}
