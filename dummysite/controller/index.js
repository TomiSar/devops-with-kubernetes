const k8s = require('@kubernetes/client-node');

const kc = new k8s.KubeConfig();
kc.loadFromDefault();

const coreApi = kc.makeApiClient(k8s.CoreV1Api);
const appsApi = kc.makeApiClient(k8s.AppsV1Api);
const networkingApi = kc.makeApiClient(k8s.NetworkingV1Api);
const watch = new k8s.Watch(kc);

const fetchHtml = async (url) => {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'DummySiteController/1.0 (DevOpsWithKubernetes)',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  return await res.text();
};

const createResourcesForDummySite = async (obj) => {
  const name = obj.metadata.name;
  const namespace = obj.metadata.namespace || 'default';
  const url = obj.spec.website_url;
  const appLabel = `dummysite-${name}`;

  console.log(
    `Processing DummySite "${name}" in "${namespace}" for URL: ${url}`,
  );

  const html = await fetchHtml(url);

  const ownerReferences = [
    {
      apiVersion: obj.apiVersion,
      kind: obj.kind,
      name: obj.metadata.name,
      uid: obj.metadata.uid,
      controller: true,
      blockOwnerDeletion: true,
    },
  ];

  // 1. ConfigMap sivun HTML-sisällölle
  const configMap = {
    metadata: { name: `${appLabel}-html`, ownerReferences },
    data: { 'index.html': html },
  };
  await coreApi.createNamespacedConfigMap(namespace, configMap).catch((err) => {
    if (err.statusCode !== 409) throw err;
  });

  // 2. Deployment (nginx tarjoilee ConfigMapin index.html-tiedoston)
  const deployment = {
    metadata: { name: `${appLabel}-dep`, ownerReferences },
    spec: {
      replicas: 1,
      selector: { matchLabels: { app: appLabel } },
      template: {
        metadata: { labels: { app: appLabel } },
        spec: {
          containers: [
            {
              name: 'nginx',
              image: 'nginx:alpine',
              ports: [{ containerPort: 80 }],
              volumeMounts: [
                {
                  name: 'html-volume',
                  mountPath: '/usr/share/nginx/html',
                },
              ],
            },
          ],
          volumes: [
            {
              name: 'html-volume',
              configMap: { name: `${appLabel}-html` },
            },
          ],
        },
      },
    },
  };
  await appsApi
    .createNamespacedDeployment(namespace, deployment)
    .catch((err) => {
      if (err.statusCode !== 409) throw err;
    });

  // 3. Service
  const service = {
    metadata: { name: `${appLabel}-svc`, ownerReferences },
    spec: {
      selector: { app: appLabel },
      ports: [{ protocol: 'TCP', port: 80, targetPort: 80 }],
    },
  };
  await coreApi.createNamespacedService(namespace, service).catch((err) => {
    if (err.statusCode !== 409) throw err;
  });

  // 4. Ingress (saavutettavissa osoitteessa http://localhost:8081/<name>)
  const ingress = {
    metadata: {
      name: `${appLabel}-ingress`,
      annotations: {
        'traefik.ingress.kubernetes.io/router.middlewares': `${namespace}-${appLabel}-strip@kubernetescrd`,
      },
      ownerReferences,
    },
    spec: {
      rules: [
        {
          http: {
            paths: [
              {
                path: `/${name}`,
                pathType: 'Prefix',
                backend: {
                  service: {
                    name: `${appLabel}-svc`,
                    port: { number: 80 },
                  },
                },
              },
            ],
          },
        },
      ],
    },
  };

  // Yksinkertaisempi Ingress ilman middlewarea (ohjaa polun / tai /<name> suoraan)
  const simpleIngress = {
    metadata: { name: `${appLabel}-ingress`, ownerReferences },
    spec: {
      rules: [
        {
          http: {
            paths: [
              {
                path: '/',
                pathType: 'Prefix',
                backend: {
                  service: {
                    name: `${appLabel}-svc`,
                    port: { number: 80 },
                  },
                },
              },
            ],
          },
        },
      ],
    },
  };
  await networkingApi
    .createNamespacedIngress(namespace, simpleIngress)
    .catch((err) => {
      if (err.statusCode !== 409) throw err;
    });

  console.log(`Created all resources for DummySite "${name}"!`);
};

const startWatching = async () => {
  console.log('Watching for DummySite resources...');
  await watch.watch(
    '/apis/stable.dwk/v1/dummysites',
    {},
    async (type, apiObj) => {
      if (type === 'ADDED') {
        try {
          await createResourcesForDummySite(apiObj);
        } catch (err) {
          console.error('Error handling DummySite:', err.message);
        }
      }
    },
    (err) => {
      if (err) console.error('Watch ended with error:', err);
      setTimeout(startWatching, 3000);
    },
  );
};

startWatching();
