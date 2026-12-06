# DOMROV LMS — References

This document collects genuine academic publications, standards, and official technical documentation relevant to the design and implementation of DOMROV. The references are formatted in an IEEE-style numbered bibliography and were checked on 6 December 2026.

These sources support the project background, design rationale, and implementation choices. They do **not** by themselves prove that a feature has been implemented or validated in DOMROV. Cite the original source in the report section where the relevant concept is discussed.

## 1. Learning management and programming assessment

[1] MoodleDocs, “Assignment activity,” *Moodle Documentation*. [Online]. Available: https://docs.moodle.org/503/en/mod/assignment/index. [Accessed: Dec. 6, 2026].

**Relevance:** A real LMS reference for assignment creation, individual and group submissions, grading, rubrics, and teacher feedback. Use it when describing common LMS assignment workflows. DOMROV is not a Moodle implementation.

[2] R. Lobb and J. Harlow, “Coderunner: a tool for assessing computer programming skills,” *ACM Inroads*, vol. 7, no. 1, pp. 47–51, 2016, doi: 10.1145/2810041.

**Relevance:** A research-based example of automated assessment of programming skills. Use it in the related-work section when discussing automated code assessment.

[3] M. Messer, N. C. C. Brown, M. Kölling, and M. Shi, “Automated Grading and Feedback Tools for Programming Education: A Systematic Review,” *ACM Transactions on Computing Education*, vol. 24, no. 1, 2024, doi: 10.1145/3636515.

**Relevance:** A systematic review of automated grading and feedback approaches in programming education. It is useful for explaining the established assessment methods, feedback limitations, and evaluation practices in this field.

## 2. AI-assisted grading and feedback

[4] K. Mohamed, M. Yousef, W. Medhat, E. H. Mohamed, G. Khoriba, and T. Arafa, “Hands-on analysis of using large language models for the auto evaluation of programming assignments,” *Information Systems*, vol. 128, Art. no. 102473, Feb. 2025, doi: 10.1016/j.is.2024.102473.

**Relevance:** Research examining the use of LLMs to evaluate programming assignments and comparing model performance with human evaluation. Use it to motivate model evaluation and human oversight.

[5] J. Cisneros-González, N. Gordo-Herrera, I. Barcia-Santos, and J. Sánchez-Soriano, “JorGPT: Instructor-Aided Grading of Programming Assignments with Large Language Models (LLMs),” *Future Internet*, vol. 17, no. 6, Art. no. 265, 2025, doi: 10.3390/fi17060265.

**Relevance:** A research example of instructor-aided LLM grading. It is particularly relevant to DOMROV's teacher review and approval of AI-generated assessment results.

[6] OpenAI, “Structured model outputs,” *OpenAI API Documentation*. [Online]. Available: https://developers.openai.com/api/docs/guides/structured-outputs. [Accessed: Dec. 6, 2026].

**Relevance:** Official technical guidance for constraining model responses to a supplied JSON Schema. Use it when explaining structured AI feedback and machine-readable evaluation results. Schema-conforming output still requires application-level validation and handling of refusals, incomplete responses, and errors.

## 3. Backend architecture, messaging, and data storage

[7] NestJS, “RabbitMQ,” *NestJS Documentation: Microservices*. [Online]. Available: https://docs.nestjs.com/microservices/rabbitmq. [Accessed: Dec. 6, 2026].

**Relevance:** Official guidance for integrating NestJS microservices with RabbitMQ, including transporter configuration and message-consumer options.

[8] RabbitMQ, “Consumer Acknowledgements and Publisher Confirms,” *RabbitMQ Documentation*. [Online]. Available: https://www.rabbitmq.com/docs/confirms. [Accessed: Dec. 6, 2026].

**Relevance:** Primary documentation for message acknowledgements and publisher confirms. Use it when discussing reliable asynchronous processing, delivery confirmation, and failure handling.

[9] PostgreSQL Global Development Group, “What Is PostgreSQL?,” *PostgreSQL 19 Documentation*. [Online]. Available: https://www.postgresql.org/docs/current/intro-whatis.html. [Accessed: Dec. 6, 2026].

**Relevance:** Official documentation for PostgreSQL and its relational database capabilities, including transactional integrity and concurrency-related features.

[10] Docker, “Docker Compose,” *Docker Documentation*. [Online]. Available: https://docs.docker.com/compose/. [Accessed: Dec. 6, 2026].

**Relevance:** Official documentation for defining and operating multi-container applications, relevant to DOMROV's local development and containerized deployment.

## 4. Security, authentication, and Cambodian payments

[11] OWASP Foundation, “OWASP Top 10:2025,” 2025. [Online]. Available: https://owasp.org/Top10/2025/. [Accessed: Dec. 6, 2026].

**Relevance:** Current OWASP awareness document for major web application security risks. Use it to structure security analysis and map specific controls and tests to identified risks.

[12] M. Jones, J. Bradley, and N. Sakimura, “JSON Web Token (JWT),” RFC 7519, Internet Engineering Task Force, May 2015. [Online]. Available: https://www.rfc-editor.org/rfc/rfc7519.html.

**Relevance:** The standards-track specification for JWT claims and token representation. Use it when explaining the format of JWTs used in authentication. It does not replace secure token validation, key management, or authorization controls.

[13] National Bank of Cambodia, “KHQR SDK Documentation: Implementation Guideline,” version 2.9, May 2025. [Online]. Available: https://bakong.nbc.gov.kh/en/download/KHQR/integration/KHQR%20SDK%20Document.pdf.

**Relevance:** Official Cambodian payment-integration documentation for KHQR. Use it as the primary technical reference for DOMROV's KHQR payment integration. Follow the relevant provider and Bakong verification requirements when implementing payment confirmation.

## 5. Source-code similarity and plagiarism research

[14] L. Prechelt, G. Malpohl, and M. Philippsen, “JPlag: Finding Plagiarisms among a Set of Programs,” University of Karlsruhe, Faculty of Informatics, Technical Report 2000-1, 2000, doi: 10.5445/IR/542000.

**Relevance:** Research on detecting similarities among program submissions. Use it as related work when discussing source-code similarity and plagiarism detection. Cite it as background research, not as evidence that DOMROV uses JPlag.

## Suggested citation placement in the project report

| Report section | Recommended references |
|---|---|
| Background: learning management systems and assignment workflows | [1] |
| Related work: automated programming assessment | [2], [3] |
| Related work: AI-assisted grading and feedback | [4], [5] |
| AI evaluation design and structured output | [4]–[6] |
| Microservices and asynchronous communication | [7], [8] |
| Database and containerized deployment | [9], [10] |
| Security analysis and authentication | [11], [12] |
| KHQR payment integration | [13] |
| Plagiarism detection and source-code similarity | [14] |

## Important documentation note

The security checklist currently shown in the project README uses category names associated with the OWASP Top 10:2021 edition. OWASP Top 10:2025 is now the current edition. If the report or README claims alignment with the 2025 edition, update the checklist and map the project's actual controls and test evidence to the 2025 categories. Do not mark a category as addressed solely because it appears in a checklist.

## Citation and academic-integrity guidance

- Cite a source immediately after the statement, design principle, or related-work claim it supports.
- Prefer the peer-reviewed papers for research claims and official vendor or standards documentation for implementation details.
- Do not copy source text verbatim into the report unless it is a clearly marked quotation.
- Do not describe Moodle, CodeRunner, JPlag, or any other referenced system as a DOMROV dependency unless the repository implementation confirms that dependency.
- Record the version and access date when citing documentation that can change over time.
