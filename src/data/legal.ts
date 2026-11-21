// Policy wording imported from the user-provided events-ph.com/privacy and /terms references.
// Original wording, dates, and contact information are retained.
export type LegalPageId = 'privacy' | 'terms'
export type LegalNode = string | { tag: 'div' | 'p' | 'h3' | 'ul' | 'li' | 'strong'; children: LegalNode[] }
export type LegalDocument = { title: string; description: string; updated: string; updatedDate: string; sections: { id: string; title: string; content: LegalNode[] }[] }

export const LEGAL_PAGES: Record<LegalPageId, LegalDocument> = {
  "privacy": {
    "title": "Privacy Policy",
    "description": "How Events PH collects, uses, and protects information when you use our platform.",
    "updated": "June 2026",
    "updatedDate": "2026-06",
    "sections": [
      {
        "id": "introduction",
        "title": "Introduction",
        "content": [
          {
            "tag": "p",
            "children": [
              "Events PH (\"we,\" \"us,\" \"our,\" or \"Company\") operates the court booking platform. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you visit our website and use our booking services."
            ]
          }
        ]
      },
      {
        "id": "information-we-collect",
        "title": "Information We Collect",
        "content": [
          {
            "tag": "h3",
            "children": [
              "2.1 Personal Information"
            ]
          },
          {
            "tag": "p",
            "children": [
              "When you register or book a court, we collect:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Name, email address, and phone number"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Billing and delivery address"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Payment information (processed securely)"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Booking history and preferences"
                ]
              }
            ]
          },
          {
            "tag": "h3",
            "children": [
              "2.2 Location Information"
            ]
          },
          {
            "tag": "p",
            "children": [
              "If you enable location services, we collect your GPS location to show nearby courts and calculate distances."
            ]
          },
          {
            "tag": "h3",
            "children": [
              "2.3 Automatic Information"
            ]
          },
          {
            "tag": "p",
            "children": [
              "We automatically collect:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Browser type and IP address"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Pages visited and time spent"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Device information and operating system"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Cookies and similar tracking technologies"
                ]
              }
            ]
          }
        ]
      },
      {
        "id": "how-we-use-your-information",
        "title": "How We Use Your Information",
        "content": [
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Process and complete your bookings"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Send booking confirmations and updates"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Process payments and handle disputes"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Improve our platform and user experience"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Send promotional emails (with your consent)"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Comply with legal obligations"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Prevent fraud and ensure security"
                ]
              }
            ]
          }
        ]
      },
      {
        "id": "information-sharing",
        "title": "Information Sharing",
        "content": [
          {
            "tag": "p",
            "children": [
              "We may share your information with:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Court Owners:"
                    ]
                  },
                  " Your booking details and contact information for court reservations"
                ]
              },
              {
                "tag": "li",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Payment Processors:"
                    ]
                  },
                  " Necessary payment information for transaction processing"
                ]
              },
              {
                "tag": "li",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Service Providers:"
                    ]
                  },
                  " Third parties that assist with email, analytics, and hosting"
                ]
              },
              {
                "tag": "li",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Legal Requirements:"
                    ]
                  },
                  " When required by law or to protect our rights"
                ]
              }
            ]
          },
          {
            "tag": "p",
            "children": [
              "We do NOT sell your personal information to third parties for marketing purposes."
            ]
          }
        ]
      },
      {
        "id": "data-security",
        "title": "Data Security",
        "content": [
          {
            "tag": "p",
            "children": [
              "We implement industry-standard security measures including SSL encryption, secure password storage, and regular security audits. However, no online transmission is completely secure. We encourage you to use strong passwords and keep your account secure."
            ]
          }
        ]
      },
      {
        "id": "your-rights",
        "title": "Your Rights",
        "content": [
          {
            "tag": "p",
            "children": [
              "You have the right to:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Access your personal information"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Correct inaccurate information"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Delete your account and data"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Opt-out of marketing communications"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Request data portability"
                ]
              }
            ]
          },
          {
            "tag": "p",
            "children": [
              "To exercise these rights, contact us at privacy@pickleballcourts.com"
            ]
          }
        ]
      },
      {
        "id": "cookies-tracking",
        "title": "Cookies & Tracking",
        "content": [
          {
            "tag": "p",
            "children": [
              "We use cookies to enhance your experience, analyze traffic, and remember your preferences. You can control cookies through your browser settings, though this may affect functionality."
            ]
          }
        ]
      },
      {
        "id": "third-party-links",
        "title": "Third-Party Links",
        "content": [
          {
            "tag": "p",
            "children": [
              "Our platform may contain links to third-party websites. We are not responsible for their privacy practices. Review their policies before sharing information."
            ]
          }
        ]
      },
      {
        "id": "children-s-privacy",
        "title": "Children's Privacy",
        "content": [
          {
            "tag": "p",
            "children": [
              "Our service is not intended for children under 13. We do not knowingly collect information from children under 13. If we learn we have collected such information, we will delete it."
            ]
          }
        ]
      },
      {
        "id": "changes-to-this-policy",
        "title": "Changes to This Policy",
        "content": [
          {
            "tag": "p",
            "children": [
              "We may update this Privacy Policy periodically. Changes become effective when posted. Your continued use of the platform constitutes acceptance of updated terms."
            ]
          }
        ]
      },
      {
        "id": "contact-us",
        "title": "Contact Us",
        "content": [
          {
            "tag": "p",
            "children": [
              "For privacy concerns or questions, contact us at:"
            ]
          },
          {
            "tag": "div",
            "children": [
              {
                "tag": "p",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Email:"
                    ]
                  },
                  " renify.official@gamil.com"
                ]
              },
              {
                "tag": "p",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Address:"
                    ]
                  },
                  " Dumaguete City, Philippines"
                ]
              }
            ]
          }
        ]
      }
    ]
  },
  "terms": {
    "title": "Terms and Conditions",
    "description": "The terms for using Events PH, including bookings, payments, acceptable use, and dispute resolution.",
    "updated": "June 2026",
    "updatedDate": "2026-06",
    "sections": [
      {
        "id": "agreement-to-terms",
        "title": "Agreement to Terms",
        "content": [
          {
            "tag": "p",
            "children": [
              "By accessing and using Events PH, you accept and agree to be bound by the terms and provision of this agreement. If you do not agree to abide by the above, please do not use this service."
            ]
          }
        ]
      },
      {
        "id": "use-license",
        "title": "Use License",
        "content": [
          {
            "tag": "p",
            "children": [
              "Permission is granted to temporarily download one copy of the materials (information or software) on Events PH for personal, non-commercial transitory viewing only. This is the grant of a license, not a transfer of title, and under this license you may not:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Modify or copy the materials"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Use the materials for any commercial purpose or for any public display"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Attempt to decompile or reverse engineer any software contained on the site"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Remove any copyright or other proprietary notations from the materials"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Transfer the materials to another person or \"mirror\" the materials on any other server"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Create automated tools or bots to access the platform"
                ]
              }
            ]
          }
        ]
      },
      {
        "id": "user-accounts",
        "title": "User Accounts",
        "content": [
          {
            "tag": "p",
            "children": [
              "When you create an account with us, you must provide accurate and complete information. You are responsible for:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Maintaining the confidentiality of your password"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "All activities under your account"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Notifying us immediately of any unauthorized access"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Keeping your information current"
                ]
              }
            ]
          }
        ]
      },
      {
        "id": "booking-and-cancellation",
        "title": "Booking and Cancellation",
        "content": [
          {
            "tag": "h3",
            "children": [
              "4.1 Bookings"
            ]
          },
          {
            "tag": "p",
            "children": [
              "Booking a court through our platform constitutes a binding agreement between you and the court owner. You agree to arrive on time and comply with court rules."
            ]
          },
          {
            "tag": "h3",
            "children": [
              "4.2 Cancellations"
            ]
          },
          {
            "tag": "p",
            "children": [
              "Cancellations made 24 hours before the booking time are eligible for a full refund. Cancellations made less than 24 hours before may be subject to a cancellation fee as determined by the court owner."
            ]
          },
          {
            "tag": "h3",
            "children": [
              "4.3 No-Show Policy"
            ]
          },
          {
            "tag": "p",
            "children": [
              "If you fail to arrive for a confirmed booking without prior cancellation, you forfeit your payment and may be prohibited from future bookings."
            ]
          }
        ]
      },
      {
        "id": "payment-terms",
        "title": "Payment Terms",
        "content": [
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "All prices are in PHP unless otherwise stated"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Payment must be completed before confirming your booking"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "We accept multiple payment methods"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Refunds are processed within 5-7 business days"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Court owners receive payment within 3-5 business days after your booking concludes"
                ]
              }
            ]
          }
        ]
      },
      {
        "id": "disclaimer-of-warranties",
        "title": "Disclaimer of Warranties",
        "content": [
          {
            "tag": "p",
            "children": [
              "The materials on Events PH are provided on an 'as is' basis. Events PH makes no warranties, expressed or implied, and hereby disclaims and negates all other warranties including, without limitation, implied warranties or conditions of merchantability, fitness for a particular purpose, or non-infringement of intellectual property or other violation of rights."
            ]
          }
        ]
      },
      {
        "id": "limitations-of-liability",
        "title": "Limitations of Liability",
        "content": [
          {
            "tag": "p",
            "children": [
              "In no event shall Events PH or its suppliers be liable for any damages (including, without limitation, damages for loss of data or profit, or due to business interruption) arising out of the use or inability to use the materials on Events PH."
            ]
          }
        ]
      },
      {
        "id": "court-owner-responsibilities",
        "title": "Court Owner Responsibilities",
        "content": [
          {
            "tag": "p",
            "children": [
              "Court owners using our platform agree to:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Maintain accurate court information and availability"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Ensure facilities meet stated descriptions"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Accommodate bookings as confirmed"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Maintain a safe and clean environment"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Respond to customer inquiries promptly"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Comply with all local regulations and health codes"
                ]
              }
            ]
          }
        ]
      },
      {
        "id": "user-code-of-conduct",
        "title": "User Code of Conduct",
        "content": [
          {
            "tag": "p",
            "children": [
              "Users agree not to:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Post false, defamatory, or abusive content"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Harass or threaten other users or staff"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Engage in illegal activities"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Violate court rules or policies"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Resell bookings without authorization"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Attempt to interfere with platform operations"
                ]
              }
            ]
          }
        ]
      },
      {
        "id": "intellectual-property-rights",
        "title": "Intellectual Property Rights",
        "content": [
          {
            "tag": "p",
            "children": [
              "All content including text, graphics, logos, images, and software is the property of Events PH or its content suppliers and protected by international copyright laws."
            ]
          }
        ]
      },
      {
        "id": "termination",
        "title": "Termination",
        "content": [
          {
            "tag": "p",
            "children": [
              "Events PH may terminate or suspend your account and access immediately, without prior notice or liability, for conduct that we believe violates these Terms or is otherwise harmful to the platform."
            ]
          }
        ]
      },
      {
        "id": "dispute-resolution",
        "title": "Dispute Resolution",
        "content": [
          {
            "tag": "p",
            "children": [
              "In the event of a dispute between users and court owners:"
            ]
          },
          {
            "tag": "ul",
            "children": [
              {
                "tag": "li",
                "children": [
                  "Users must report issues within 48 hours of the booking"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Events PH will attempt to mediate disputes"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Refunds or credits will be determined based on the situation"
                ]
              },
              {
                "tag": "li",
                "children": [
                  "Unresolved disputes may result in account termination"
                ]
              }
            ]
          }
        ]
      },
      {
        "id": "changes-to-terms",
        "title": "Changes to Terms",
        "content": [
          {
            "tag": "p",
            "children": [
              "Events PH may revise these terms of service for the site at any time without notice. By using this site, you are agreeing to be bound by the then current version of these terms of service."
            ]
          }
        ]
      },
      {
        "id": "governing-law",
        "title": "Governing Law",
        "content": [
          {
            "tag": "p",
            "children": [
              "These terms and conditions are governed by and construed in accordance with the laws of the Philippines, and you irrevocably submit to the exclusive jurisdiction of the courts in the Philippines."
            ]
          }
        ]
      },
      {
        "id": "contact-information",
        "title": "Contact Information",
        "content": [
          {
            "tag": "p",
            "children": [
              "For questions about these Terms of Service, contact us at:"
            ]
          },
          {
            "tag": "div",
            "children": [
              {
                "tag": "p",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Email:"
                    ]
                  },
                  " renify.official@gmail.com"
                ]
              },
              {
                "tag": "p",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Phone:"
                    ]
                  },
                  " +63 (991) 222-5319"
                ]
              },
              {
                "tag": "p",
                "children": [
                  {
                    "tag": "strong",
                    "children": [
                      "Address:"
                    ]
                  },
                  " Dumaguete City, Philippines"
                ]
              }
            ]
          }
        ]
      }
    ]
  }
}
