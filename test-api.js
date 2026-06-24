const http = require('http');

async function testApi() {
  const baseUrl = 'http://localhost:5000/api';
  console.log('--- Starting API Tests ---');

  const makeRequest = (method, path, body = null, token = null) => {
    return new Promise((resolve, reject) => {
      const url = new URL(`${baseUrl}${path}`);
      const options = {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: method,
        headers: {
          'Content-Type': 'application/json',
        }
      };

      if (token) {
        options.headers['Authorization'] = `Bearer ${token}`;
      }

      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(data) });
          } catch (e) {
            resolve({ status: res.statusCode, data });
          }
        });
      });

      req.on('error', (e) => reject(e));

      if (body) {
        req.write(JSON.stringify(body));
      }
      req.end();
    });
  };

  try {
    // 1. Test GET Properties
    console.log('\n[1] Testing GET /properties (Public)');
    let res = await makeRequest('GET', '/properties');
    console.log(`Status: ${res.status}`);
    console.log(`Response:`, res.data);

    // 2. Test Login
    console.log('\n[2] Testing POST /auth/login');
    res = await makeRequest('POST', '/auth/login', {
      email: 'admin@example.com',
      password: 'ChangeThisPassword123'
    });
    console.log(`Status: ${res.status}`);
    console.log(`Success:`, res.data.success);
    
    let token = null;
    if (res.data && res.data.data && res.data.data.token) {
      token = res.data.data.token;
      console.log('Token acquired successfully.');
    } else {
      console.log('Failed to get token. Make sure you seeded the admin user.');
      return;
    }

    // 3. Test GET /auth/me
    console.log('\n[3] Testing GET /auth/me (Protected)');
    res = await makeRequest('GET', '/auth/me', null, token);
    console.log(`Status: ${res.status}`);
    console.log(`Response:`, res.data);

    // 4. Test POST Properties
    console.log('\n[4] Testing POST /properties (Protected)');
    res = await makeRequest('POST', '/properties', {
      title: "Test Property",
      description: "A beautiful test property",
      price: 500000,
      address: "123 Test St",
      city: "Test City",
      bedrooms: 3,
      bathrooms: 2,
      sqft: 1500,
      propertyType: "HOUSE",
      listingType: "SALE",
      status: "Available"
    }, token);
    console.log(`Status: ${res.status}`);
    console.log(`Response:`, res.data);
    
    let propertyId = null;
    if (res.data && res.data.data) {
      propertyId = res.data.data.id;
    }

    // 5. Test GET Property by ID
    if (propertyId) {
      console.log(`\n[5] Testing GET /properties/${propertyId} (Public)`);
      res = await makeRequest('GET', `/properties/${propertyId}`);
      console.log(`Status: ${res.status}`);
      console.log(`Response:`, res.data);
    }

    // 6. Test POST Leads
    console.log('\n[6] Testing POST /leads (Public)');
    res = await makeRequest('POST', '/leads', {
      name: "John Doe",
      email: "john@example.com",
      phone: "1234567890",
      message: "I am interested in the test property."
    });
    console.log(`Status: ${res.status}`);
    console.log(`Response:`, res.data);
    
    let leadId = null;
    if (res.data && res.data.data) {
      leadId = res.data.data.id;
    }

    // 7. Test GET Leads
    console.log('\n[7] Testing GET /leads (Protected)');
    res = await makeRequest('GET', '/leads', null, token);
    console.log(`Status: ${res.status}`);
    console.log(`Response:`, res.data);

    // 8. Test DELETE Property
    if (propertyId) {
      console.log(`\n[8] Testing DELETE /properties/${propertyId} (Protected)`);
      res = await makeRequest('DELETE', `/properties/${propertyId}`, null, token);
      console.log(`Status: ${res.status}`);
      console.log(`Response:`, res.data);
    }

    // 9. Test DELETE Lead
    if (leadId) {
      console.log(`\n[9] Testing DELETE /leads/${leadId} (Protected)`);
      res = await makeRequest('DELETE', `/leads/${leadId}`, null, token);
      console.log(`Status: ${res.status}`);
      console.log(`Response:`, res.data);
    }

  } catch (error) {
    console.error('Error during testing:', error);
  }
}

testApi();
