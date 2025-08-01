const express = require('express');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const cors = require('cors');
const cheerio = require('cheerio');
const app = express();
const upload = multer({ storage: multer.memoryStorage() });
const requestIp = require('request-ip');

app.use(requestIp.mw());

app.set('trust proxy', true);

app.use(cors({
  origin: '*',  // This allows all origins
  credentials: true
}));

app.use(express.json());  // To parse JSON bodies

// Add this new route for testing
app.get('/test', (req, res) => {
    res.json({ message: 'Server is running correctly!' });
});

app.post('/create-gif', upload.array('files[]'), async (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET,PUT,POST,DELETE');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  
  const clientIP = req.clientIp;
  console.log(`Received ${req.files.length} images from IP: ${clientIP}`);

  try {
    const form = new FormData();
    req.files.forEach((file, index) => {
      form.append('files[]', file.buffer, file.originalname);
    });
    form.append('upload', '1');

    const uploadResponse = await axios.post('https://ezgif.com/maker', form, {
      headers: {
        ...form.getHeaders(),
        'referer': 'https://ezgif.com/maker',
        'origin': 'https://ezgif.com',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
      }
    });

    // Process the response and create the GIF
    const $ = cheerio.load(uploadResponse.data);
    let nextFormAction = $('form').attr('action');

    if (!nextFormAction) {
      throw new Error('Failed to find the next form action URL.');
    }

    if (nextFormAction.includes('https://ezgif.com')) {
      nextFormAction = nextFormAction.replace('https://ezgif.com', '');
    }

    const fullNextFormAction = `https://ezgif.com${nextFormAction.startsWith('/') ? nextFormAction : '/' + nextFormAction}`;

    const fileInputs = $('input[name="files[]"]');
    const fileNames = fileInputs.map((_, el) => $(el).val()).get();

    const delayInputs = $('input[name="delays[]"]');
    const delays = delayInputs.map(() => req.body.delayTime || '100').get(); // Using delayTime from request body or default to 100ms

    const gifCreateForm = new FormData();
    gifCreateForm.append('ajax', 'true');
    gifCreateForm.append('file', nextFormAction.split('/').pop());

    fileNames.forEach((fileName, index) => {
      gifCreateForm.append('files[]', fileName);
      gifCreateForm.append('delays[]', delays[index]);
    });

    gifCreateForm.append('loop', req.body.loopCount || '0');
    gifCreateForm.append('dfrom', '1');
    gifCreateForm.append('dto', fileNames.length.toString());
    gifCreateForm.append('delay', req.body.delayTime || '100');
    gifCreateForm.append('fader-delay', req.body.faderDelay || '6');
    gifCreateForm.append('fader-frames', req.body.faderFrames || '10');

    if (req.body.crossfadeFrames === 'true') {
      gifCreateForm.append('fader', 'on');
      if (req.body.faderSkipLast === 'true') {
        gifCreateForm.append('fader-skip-last', 'on');
      }
    }

    if (req.body.globalColorMap === 'true') {
      gifCreateForm.append('global_colormap', 'on');
    }

    if (req.body.frameStack === 'true') {
      gifCreateForm.append('nostack', 'on');
      if (req.body.keepFirst === 'true') {
        gifCreateForm.append('keep-first', 'on');
      }
      if (req.body.skipFirst === 'true') {
        gifCreateForm.append('skip-first', 'on');
      }
    }

    gifCreateForm.append('ajax', 'true');

    // Log the payload of the second request
    //console.log('Payload for second request:', gifCreateForm);

    const gifCreateResponse = await axios.post(fullNextFormAction + '?ajax=true', gifCreateForm, {
      headers: {
        ...gifCreateForm.getHeaders(),
        'referer': fullNextFormAction,
        'origin': 'https://ezgif.com',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
      }
    });

    const gifDoc = cheerio.load(gifCreateResponse.data);
    const gifUrl = gifDoc('a.save').attr('href');

    if (gifUrl) {
        const fullGifUrl = `https://ezgif.com${gifUrl}`;
        const filename = `Timer_${Date.now()}.gif`;
        
        const currentTime = new Date().toLocaleString();
        console.log(`GIF created successfully on ${currentTime}`);
        console.log('-----------------------------------------------')
        
        // Fetch the GIF file
        const gifResponse = await axios.get(fullGifUrl, { responseType: 'arraybuffer' });
        
        // Send the GIF file directly to the client
        res.setHeader('Content-Type', 'image/gif');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(gifResponse.data);

        //console.log(`GIF sent back to IP: ${clientIP}`);
      } else {
        throw new Error('Failed to extract the GIF URL.');
      }
    } catch (error) {
      console.error(`Error for IP ${clientIP}:`, error);
      res.status(500).json({ error: 'Failed to create GIF', details: error.message });
    }
  
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
