<?php
// Copy to deploy-config.php, fill in, and upload to the folder ABOVE public_html.
// Never commit the real deploy-config.php.
return [
    // Same value as the "Secret" field on the GitHub webhook.
    'webhook_secret' => '',
    // Fine-grained GitHub token: this repo only, Contents = Read-only.
    'github_token' => '',
    'repo' => 'thelloydvitols/my-portfolio',
    'branch' => 'main',
];
