## Exercise 3.9: DBaaS vs DIY

When choosing how to run a database for a Kubernetes application, the two main options are using a managed **Database as a Service (DBaaS)** (such as Google Cloud SQL or AWS RDS) or running a **Do-It-Yourself (DIY)** database inside the Kubernetes cluster (such as a PostgreSQL `StatefulSet`).

### Comparison Overview

| Aspect                             | DBaaS (Managed Database)                                                                                                                          | DIY (Database in Kubernetes)                                                                                                                                    |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Initialization Work**            | **Low.** Created in minutes via cloud console, CLI, or Terraform with sensible defaults.                                                          | **High.** Requires writing and configuring `StatefulSets`, `Services`, `PersistentVolumeClaims`, `Secrets`, and initialization scripts.                         |
| **Initialization & Running Costs** | **Higher direct cost.** Cloud providers charge a premium for managed instances, high availability, and storage, though engineering time is saved. | **Lower direct infrastructure cost.** Uses existing cluster compute and block storage without management markups, but increases developer/ops labor costs.      |
| **Maintenance**                    | **Minimal.** Automated OS patches, database minor upgrades, security fixes, and built-in monitoring/failover.                                     | **Heavy.** Team is responsible for database upgrades, security patches, scaling, connection pooling, and troubleshooting pod/storage issues.                    |
| **Backups & Recovery**             | **Built-in & effortless.** Automated daily snapshots, point-in-time recovery (PITR), and one-click restores out of the box.                       | **Manual setup required.** Requires configuring custom `CronJobs` (e.g., `pg_dump`), external object storage (S3/GCS), and manually testing restore procedures. |

### Pros and Cons

#### DBaaS (e.g., Google Cloud SQL)

- **Pros:**
  - Fast setup with minimal configuration effort.
  - Automated backups, point-in-time recovery, and straightforward scaling/high availability.
  - Significantly reduces operational overhead and the risk of human error during updates or outages.
- **Cons:**
  - More expensive in monthly cloud bills compared to raw compute/storage.
  - Less control over low-level database configurations, custom extensions, and underlying OS settings.
  - Potential vendor lock-in to a specific cloud provider.

#### DIY (PostgreSQL StatefulSet in Kubernetes)

- **Pros:**
  - Full control over database configuration, versions, extensions, and hardware resources.
  - Cloud-agnostic and portable across any Kubernetes environment (local `k3d`, on-premise, or any cloud).
  - No extra management fees on top of basic cluster resources.
- **Cons:**
  - Steep learning curve and high initial setup effort (`StatefulSet`, `PVC`, `ReadWriteOnce` limitations).
  - High ongoing maintenance burden (upgrades, high availability, failover, and monitoring).
  - Backups and disaster recovery must be built, automated, and verified manually.

### Conclusion

For most production workloads, **DBaaS** is preferred because the savings in engineering time, automated maintenance, and reliable backups outweigh the higher infrastructure cost. **DIY** is best suited when strict cloud portability, custom database modifications, or tight infrastructure budgets with experienced DevOps staff are required.

## Exercise 3.12: GKE Application Logs

In GKE, container logs are collected automatically to Google Cloud Logging (Logs Explorer). The logs for creating a new todo can be filtered using the following LQL query:

text resource.type="k8s_container" resource.labels.namespace_name="project" resource.labels.container_name="todo-backend"
